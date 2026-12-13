import { prosemirrorJSONToYDoc, yDocToProsemirrorJSON } from '@tiptap/y-tiptap'
import type { Pool } from 'pg'
import * as Y from 'yjs'
import { documentSchema, serializeDocumentContent } from './document-content.js'
import { validDocumentDiagrams } from './document-diagrams.js'

const field = 'body'
const maxStateBytes = 2 * 1024 * 1024

export function initialDocumentState(content: unknown) {
  const seeded = prosemirrorJSONToYDoc(documentSchema, content, field)
  try {
    return Buffer.from(Y.encodeStateAsUpdate(seeded))
  } finally {
    seeded.destroy()
  }
}

function mergeUpdate(state: Buffer, update: Buffer) {
  const document = new Y.Doc()
  try {
    document.getXmlFragment(field)
    Y.applyUpdate(document, state)
    Y.applyUpdate(document, update)
    if (document.store.pendingStructs || document.store.pendingDs || !validDocumentDiagrams(document)) return null

    const snapshot = yDocToProsemirrorJSON(document, field)
    const content = serializeDocumentContent(snapshot.content.length ? snapshot : {
      type: 'doc', content: [{ type: 'paragraph' }],
    })
    const merged = Buffer.from(Y.encodeStateAsUpdate(document))
    if (!content || merged.length > maxStateBytes) return null
    return { state: merged, content }
  } catch {
    return null
  } finally {
    document.destroy()
  }
}

export async function syncDocument(database: Pool, accessSql: string, userId: string, projectId: string, documentId: string, update?: Buffer) {
  const client = await database.connect()
  try {
    await client.query('BEGIN')
    const { rows: [record] } = await client.query<{ content: unknown; collaboration_state: Buffer | null; content_preview: string | null; role: 'view' | 'edit' }>(
      `SELECT d.content, d.collaboration_state, d.content_preview, access.role FROM documents d
       JOIN LATERAL (SELECT COALESCE(g.role, 'view') AS role ${accessSql} AND p.id = $2) access ON true
       WHERE d.project_id = $2 AND d.id = $3 FOR UPDATE OF d`,
      [userId, projectId, documentId],
    )
    if (!record || (update && record.role !== 'edit')) {
      await client.query('ROLLBACK')
      return { status: record ? 'forbidden' : 'unavailable' } as const
    }

    let state = record.collaboration_state ?? initialDocumentState(record.content)
    // Persist the seed before merging even when the first request is a write.
    if (!record.collaboration_state) {
      await client.query('UPDATE documents SET collaboration_state = $2 WHERE id = $1', [documentId, state])
    }

    let previewChanged = false
    if (update) {
      const merged = mergeUpdate(state, update)
      if (!merged) {
        await client.query('ROLLBACK')
        return { status: 'invalid' } as const
      }
      state = merged.state
      const { rows: [saved] } = await client.query<{ content_preview: string | null }>(
        `UPDATE documents SET collaboration_state = $2, content = $3::jsonb,
         content_version = CASE WHEN content = $3::jsonb THEN content_version ELSE content_version + 1 END
         WHERE id = $1 RETURNING content_preview`,
        [documentId, state, merged.content],
      )
      previewChanged = saved.content_preview !== record.content_preview
    }

    await client.query('COMMIT')
    return { status: 'ready', state, previewChanged } as const
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }
}
