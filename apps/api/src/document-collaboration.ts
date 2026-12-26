import { yDocToProsemirrorJSON } from '@tiptap/y-tiptap'
import type { Pool } from 'pg'
import * as Y from 'yjs'
import { recordEdit, stateFields, type DocumentState } from './revision-storage.js'
import { initialDocumentState, serializeDocumentContent } from './document-content.js'
import { ensureSectionIds, needsSectionIds, sectionOwners } from './document-sections.js'
import { guardRepositoryVisuals, validDocumentDiagrams } from './document-diagrams.js'

const field = 'body'
const maxStateBytes = 2 * 1024 * 1024

export function decodeState(state: Buffer, update?: Buffer, visualProject?: string) {
  const result = mergeState(state, update, visualProject)
  return result === 'too-large' ? null : result
}

function mergeState(state: Buffer, update?: Buffer, visualProject?: string) {
  const document = new Y.Doc()
  try {
    const body = document.getXmlFragment(field)
    Y.applyUpdate(document, state)
    const owners = update ? sectionOwners(body) : undefined
    const check = visualProject ? guardRepositoryVisuals(document, visualProject) : undefined
    if (update) Y.applyUpdate(document, update)
    if (document.store.pendingStructs || document.store.pendingDs || !validDocumentDiagrams(document)) return null

    const images = check?.()
    if (images === null) return null
    ensureSectionIds(body, owners)
    const merged = Buffer.from(Y.encodeStateAsUpdate(document))
    if (merged.length > maxStateBytes) return 'too-large' as const
    const snapshot = yDocToProsemirrorJSON(document, field)
    const content = serializeDocumentContent(snapshot.content.length ? snapshot : {
      type: 'doc', content: [{ type: 'paragraph' }],
    })
    if (!content) return null
    return { state: merged, content, images }
  } catch {
    return null
  } finally {
    document.destroy()
  }
}

export async function syncDocument(database: Pool, accessSql: string, userId: string, projectId: string, documentId: string, update?: Buffer, generation = '1', visualsOnly = false) {
  const client = await database.connect()
  try {
    await client.query('BEGIN')
    const { rows: [record] } = await client.query<DocumentState & { content_preview: string | null; role: 'view' | 'edit'; repository: boolean }>(
      `SELECT ${stateFields}, d.content_preview,
       EXISTS (SELECT 1 FROM repository_sources WHERE document_id = d.id) AS repository, access.role FROM documents d
       JOIN LATERAL (SELECT COALESCE(g.role, 'view') AS role ${accessSql} AND p.id = $2) access ON true
       WHERE d.project_id = $2 AND d.id = $3 FOR UPDATE OF d`,
      [userId, projectId, documentId],
    )
    if (!record || (update && (record.role !== 'edit' || record.repository !== visualsOnly))) {
      await client.query('ROLLBACK')
      return { status: record ? 'forbidden' : 'unavailable' } as const
    }

    if (update && generation !== record.collaboration_generation) {
      await client.query('ROLLBACK')
      return { status: 'restored' } as const
    }
    let state = record.collaboration_state ?? initialDocumentState(record.content)
    // Upgrade old headings once under the same lock as edits. Preserve Yjs
    // identities and diagram anchors, without attributing a human edit.
    if (needsSectionIds(record.content)) {
      const upgraded = decodeState(state)
      if (!upgraded) throw new Error('Cannot initialize document sections')
      const { rows: [saved] } = await client.query(
        `UPDATE documents SET collaboration_state = $2, content = $3::jsonb, content_version = content_version + 1
         WHERE id = $1 RETURNING live_version, content`, [documentId, upgraded.state, upgraded.content],
      )
      state = upgraded.state
      record.collaboration_state = state
      record.live_version = saved.live_version
      record.content = saved.content
    }
    // Persist the seed before merging even when the first request is a write.
    if (!record.collaboration_state) {
      await client.query('UPDATE documents SET collaboration_state = $2 WHERE id = $1', [documentId, state])
    }

    let previewChanged = false
    if (update) {
      const merged = mergeState(state, update, visualsOnly ? projectId : undefined)
      if (merged === 'too-large') {
        await client.query('ROLLBACK')
        return { status: 'too-large' } as const
      }
      if (!merged) {
        await client.query('ROLLBACK')
        return { status: 'invalid' } as const
      }
      if (merged.images?.length) {
        const images = await client.query(
          'SELECT id FROM project_images WHERE project_id = $1 AND id = ANY($2::uuid[])', [projectId, merged.images])
        if (images.rowCount !== merged.images.length) {
          await client.query('ROLLBACK')
          return { status: 'invalid' } as const
        }
      }
      state = merged.state
      const { rows: [saved] } = await client.query<{ content_preview: string | null; live_version: string }>(
        `UPDATE documents SET collaboration_state = $2, content = $3::jsonb,
         content_version = CASE WHEN content = $3::jsonb THEN content_version ELSE content_version + 1 END
         WHERE id = $1 RETURNING content_preview, live_version`,
        [documentId, state, merged.content],
      )
      await recordEdit(client, record, saved.live_version, userId)
      record.live_version = saved.live_version
      record.content = JSON.parse(merged.content)
      previewChanged = saved.content_preview !== record.content_preview
    }

    await client.query('COMMIT')
    return { status: 'ready', state, content: record.content, previewChanged, generation: record.collaboration_generation, liveVersion: record.live_version, title: record.title } as const
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }
}
