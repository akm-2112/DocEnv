import { randomUUID } from 'node:crypto'
import type { Pool, PoolClient, QueryResultRow } from 'pg'
import { initialDocumentState } from './document-content.js'

export const revisionMetadata = `r.id, r.revision_number AS "revisionNumber", r.live_version AS "liveVersion",
  r.title, r.name, r.source, r.created_at AS "createdAt", r.created_by AS "createdBy",
  r.contributor_ids AS "contributorIds", r.restored_from_id AS "restoredFromId",
  r.personal_token_id AS "personalTokenId", r.section_id AS "sectionId"`

export type DocumentState = {
  id: string
  title: string
  collaboration_generation: string
  live_version: string
  revision_number: string
  content: unknown
  collaboration_state: Buffer | null
  pending_contributors: string[]
}

export const stateFields = `d.id, d.title, d.collaboration_generation, d.live_version, d.revision_number, d.content,
  d.collaboration_state, d.pending_contributors`

export async function transaction<T>(database: Pool, work: (client: PoolClient) => Promise<T>) {
  const client = await database.connect()
  try {
    await client.query('BEGIN')
    const result = await work(client)
    await client.query('COMMIT')
    return result
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }
}

// Caller holds the document row lock. A baseline can intentionally represent
// the state immediately before the first edit in this transaction.
export async function captureRevision(client: PoolClient, doc: DocumentState, action?:
  { name: string; userId: string } | { restoredFrom: string; userId: string } |
  { tokenId: string; sectionId: string; userId: string } | { sync: true; tokenId: string; userId: string }) {
  const automated = action && 'tokenId' in action ? action : null
  const source = !action ? 'automatic' : 'sync' in action ? 'sync' : automated ? 'ai' : 'name' in action ? 'manual' : 'restore'
  const snapshot = doc.collaboration_state ?? initialDocumentState(doc.content)
  const { rows: [revision] } = await client.query(
    `WITH numbered AS (
       UPDATE documents SET revision_number = revision_number + 1,
         revision_due_at = NULL, pending_contributors = '{}'
       WHERE id = $1 RETURNING id, revision_number
     )
     INSERT INTO document_revisions AS r
       (id, document_id, revision_number, live_version, title, snapshot, source, name, created_by, contributor_ids, restored_from_id, personal_token_id, section_id)
     SELECT $2, id, revision_number, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12 FROM numbered
     RETURNING ${revisionMetadata}`,
    [doc.id, randomUUID(), doc.live_version, doc.title, snapshot, source,
      action && 'name' in action ? action.name : null, action?.userId ?? null, doc.pending_contributors,
      action && 'restoredFrom' in action ? action.restoredFrom : null, automated?.tokenId ?? null,
      automated && 'sectionId' in automated ? automated.sectionId : null],
  )
  return revision
}

export async function recordEdit(client: PoolClient, before: DocumentState, liveVersion: string, userId: string) {
  if (liveVersion === before.live_version || before.pending_contributors.includes(userId)) return
  if (before.revision_number === '0') await captureRevision(client, before)
  await client.query(
    `UPDATE documents SET revision_due_at = COALESCE(revision_due_at, clock_timestamp() + interval '10 minutes'),
       pending_contributors = array_append(pending_contributors, $2::text) WHERE id = $1`,
    [before.id, userId],
  )
}

// Title and legacy JSON saves need the same before-state and edit tracking as Yjs.
export function editDocument<T extends QueryResultRow>(
  database: Pool, accessSql: string, userId: string, projectId: string, documentId: string,
  statement: string, values: unknown[],
) {
  return transaction(database, async client => {
    const { rows: [before] } = await client.query<DocumentState>(
      `SELECT ${stateFields} FROM documents d WHERE d.project_id = $2 AND d.id = $3
       AND EXISTS (SELECT 1 ${accessSql} AND p.id = $2 AND g.role = 'edit') FOR UPDATE OF d`,
      [userId, projectId, documentId],
    )
    if (!before) return
    if ((await client.query('SELECT 1 FROM repository_sources WHERE document_id = $1', [documentId])).rowCount) {
      return 'repository' as const
    }
    const { rows: [saved] } = await client.query<T & { live_version: string }>(statement, [documentId, ...values])
    if (!saved) return
    const { live_version, ...result } = saved
    await recordEdit(client, before, live_version, userId)
    return result
  })
}

export async function preserveCurrentRevision(client: PoolClient, doc: DocumentState) {
  const backup = await client.query(
    'SELECT id FROM document_revisions WHERE document_id = $1 AND revision_number = $2 AND live_version = $3 FOR SHARE',
    [doc.id, doc.revision_number, doc.live_version],
  )
  return backup.rows[0] ?? await captureRevision(client, doc)
}
