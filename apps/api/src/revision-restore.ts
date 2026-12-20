import type { PoolClient } from 'pg'
import { decodeState } from './document-collaboration.js'
import { replaceVisuals } from './repository-visuals.js'
import { documentSchema } from './document-content.js'
import { preserveCurrentRevision, captureRevision, stateFields, type DocumentState } from './revision-storage.js'

async function assetsAvailable(client: PoolClient, projectId: string, content: string, images: string[] = []) {
  const ids = new Set(images)
  let valid = true
  documentSchema.nodeFromJSON(JSON.parse(content)).descendants(node => {
    if (node.type.name !== 'image') return
    const src: string = node.attrs.src
    if (!src.startsWith('/')) return
    const [, , project, , image] = src.slice(1).toLowerCase().split('/')
    if (project !== projectId.toLowerCase()) valid = false
    ids.add(image)
  })
  if (!valid || !ids.size) return valid
  const result = await client.query(
    'SELECT id FROM project_images WHERE project_id = $1 AND id::text = ANY($2::text[]) FOR KEY SHARE',
    [projectId, [...ids]],
  )
  return result.rowCount === ids.size
}

// All writers take the same document lock. The expected version protects the
// preview, while the new generation fences off updates from every old editor.
export async function restoreRevision(client: PoolClient, accessSql: string, userId: string,
  projectId: string, documentId: string, revisionId: string, expected: string, visualsOnly: boolean) {
  const missing = { status: 404, body: { message: 'Document or revision not found' } }
  const { rows: [doc] } = await client.query<DocumentState & { role: string }>(
    `SELECT ${stateFields}, access.role FROM documents d
     JOIN LATERAL (SELECT COALESCE(g.role, 'view') AS role ${accessSql} AND p.id = $2) access ON true
     WHERE d.project_id = $2 AND d.id = $3 FOR UPDATE OF d`, [userId, projectId, documentId],
  )
  if (!doc) return missing
  if (doc.role !== 'edit') return { status: 403, body: { message: 'Edit access is required' } }
  if (doc.live_version !== expected) return { status: 409, body: { message: 'Review the latest changes' } }
  const { rows: [source] } = await client.query(
    'SELECT title, snapshot, format_version FROM document_revisions WHERE document_id = $1 AND id = $2 FOR SHARE',
    [doc.id, revisionId],
  )
  if (!source) return missing
  const ownership = await client.query(
    `SELECT EXISTS (SELECT 1 FROM repository_sources WHERE document_id = $1) AS synced,
            EXISTS (SELECT 1 FROM document_revisions WHERE document_id = $1 AND source = 'sync') AS was_synced`,
    [doc.id],
  )
  const { synced, was_synced } = ownership.rows[0]
  if (visualsOnly !== synced || (!synced && was_synced)) {
    return { status: 422, body: { message: 'Restore mode does not match document ownership' } }
  }
  const historical = source.format_version === 1 ? decodeState(source.snapshot) : null
  const visuals = visualsOnly && historical && doc.collaboration_state
    ? replaceVisuals(doc.collaboration_state, historical.state, projectId) : null
  const decoded = visualsOnly ? visuals && decodeState(visuals.state) : historical
  if (!decoded || !await assetsAvailable(client, projectId, decoded.content, visuals?.images)) {
    return { status: 422, body: { message: 'Invalid revision or missing project image' } }
  }

  const previous = await preserveCurrentRevision(client, doc)
  const { rows: [restored] } = visualsOnly ? await client.query<DocumentState>(
    `UPDATE documents AS d SET collaboration_state = $2, collaboration_generation = collaboration_generation + 1
     WHERE id = $1 RETURNING ${stateFields}`, [doc.id, decoded.state],
  ) : await client.query<DocumentState>(
    `UPDATE documents AS d SET title = $2, collaboration_state = $3, content = $4::jsonb,
       content_version = content_version + 1, collaboration_generation = collaboration_generation + 1
     WHERE id = $1 RETURNING ${stateFields}`, [doc.id, source.title, decoded.state, decoded.content],
  )
  const revision = await captureRevision(client, restored, { userId, restoredFrom: revisionId })
  return { status: 201, body: { revision, backupId: previous.id, generation: restored.collaboration_generation } }
}
