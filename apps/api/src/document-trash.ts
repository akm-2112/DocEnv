import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import type { Pool, PoolClient } from 'pg'
import { z } from 'zod'
import { transaction } from './revision-storage.js'

export const trashDays = 30
export const trashBatchSize = 250
const selection = z.strictObject({ documents: z.array(z.uuid().toLowerCase()).min(1).max(1000) })
  .refine(({ documents }) => new Set(documents).size === documents.length)

type Connection = { id: string; first_id: string | null; second_id: string | null }
type Card = { x: number; y: number; width: number | null; height: number | null; style: object; z_index: number }
type Trash = { card: Card; connections: Connection[]; source?: object }

// Take locks in the order of canvas writes: access, project, then documents. An
// edit can hold its document and then check the project key, so do not block that.
async function editProject(client: PoolClient, userId: string, projectId: string) {
  const { rows: [grant] } = await client.query<{ admin: boolean }>(
    `SELECT m.role = 'admin' AS admin FROM project_access_grants g JOIN workspace_memberships m USING (workspace_id, user_id)
     WHERE g.user_id = $1 AND g.project_id = $2 AND g.role = 'edit' FOR SHARE`, [userId, projectId])
  if (grant) await client.query('SELECT id FROM projects WHERE id = $1 FOR NO KEY UPDATE', [projectId])
  return grant
}

async function trashDocuments(client: PoolClient, userId: string, projectId: string, ids: string[]) {
  const { rows: documents } = await client.query<{ id: string }>(
    'SELECT id FROM documents WHERE project_id = $1 AND id = ANY($2::uuid[]) ORDER BY id FOR UPDATE', [projectId, ids])
  if (documents.length !== ids.length) return 409
  const { rows: sources } = await client.query(
    'SELECT * FROM repository_sources WHERE document_id = ANY($1::uuid[]) FOR UPDATE', [ids])
  // Git still owns these. Remove the file there first.
  if (sources.some(source => source.state !== 'missing')) return 403
  const { rows: cards } = await client.query<Card & { id: string }>(
    `SELECT id, x, y, width, height, style, z_index FROM canvas_objects
     WHERE project_id = $1 AND id = ANY($2::uuid[]) FOR UPDATE`, [projectId, ids])
  const { rows: connections } = await client.query<Connection>(
    `SELECT * FROM canvas_connections WHERE project_id = $1
     AND (first_id = ANY($2::uuid[]) OR second_id = ANY($2::uuid[]))`, [projectId, ids])
  const trash = new Map<string, Trash>(cards.map(({ id, ...card }) => [id, { card, connections: [] }]))
  for (const { document_id, ...source } of sources) trash.get(document_id)!.source = source
  // One document keeps each connection, including one between two deleted documents.
  for (const connection of connections) (trash.get(connection.first_id!) ?? trash.get(connection.second_id!))!.connections.push(connection)

  await client.query('DELETE FROM repository_sources WHERE document_id = ANY($1::uuid[])', [ids])
  await client.query('DELETE FROM canvas_objects WHERE project_id = $1 AND id = ANY($2::uuid[])', [projectId, ids])
  await client.query(
    `UPDATE document_records d SET trashed_at = now(), trashed_by = $2, trash = change.trash
     FROM jsonb_to_recordset($1::jsonb) AS change(id uuid, trash jsonb) WHERE d.id = change.id`,
    [JSON.stringify(Array.from(trash, ([id, value]) => ({ id, trash: value }))), userId])
  return 200
}

async function restoreDocuments(client: PoolClient, projectId: string, ids: string[]) {
  const { rows: documents } = await client.query<{ id: string; trash: Trash }>(
    `SELECT id, trash FROM document_records WHERE project_id = $1 AND id = ANY($2::uuid[]) AND trashed_at IS NOT NULL
     ORDER BY id FOR UPDATE`, [projectId, ids])
  if (documents.length !== ids.length) return 409
  await client.query('UPDATE document_records SET trashed_at = NULL, trashed_by = NULL, trash = NULL WHERE id = ANY($1::uuid[])', [ids])
  // Frames may have moved. Join the one around the card now, as a new card would.
  await client.query(
    `INSERT INTO canvas_objects (project_id, id, kind, document_id, x, y, width, height, style, z_index, frame_id)
     SELECT $1, c.id, 'document', c.id, c.x, c.y, c.width, c.height, c.style, c.z_index,
       (SELECT f.id FROM canvas_objects f WHERE f.project_id = $1 AND f.kind = 'frame'
          AND abs(c.x - f.x) <= f.width / 2.0 AND abs(c.y - f.y) <= f.height / 2.0
        ORDER BY f.z_index DESC, f.id DESC LIMIT 1)
     FROM jsonb_to_recordset($2::jsonb) AS c(id uuid, x int, y int, width int, height int, style jsonb, z_index int)`,
    [projectId, JSON.stringify(documents.map(({ id, trash }) => ({ id, ...trash.card })))])

  const connections = documents.flatMap(({ trash }) => trash.connections)
  const ends = [...new Set(connections.flatMap(({ first_id, second_id }) => [first_id, second_id]).filter(id => id !== null))]
  const { rows: found } = await client.query<{ id: string; active: boolean }>(
    `SELECT id, true AS active FROM canvas_objects WHERE project_id = $1 AND id = ANY($2::uuid[])
     UNION ALL SELECT id, false FROM document_records WHERE project_id = $1 AND id = ANY($2::uuid[]) AND trashed_at IS NOT NULL`,
    [projectId, ends])
  const active = new Map(found.map(row => [row.id, row.active]))
  const restored = [], waiting = []
  for (const connection of connections) {
    const missing = [connection.first_id, connection.second_id].filter(id => id !== null && !active.get(id))
    if (!missing.length) restored.push(connection)
    // Hand the connection to its other document, which is still in the trash.
    else if (active.has(missing[0]!)) waiting.push({ id: missing[0], connection })
  }
  // Someone may have connected the same pair again since. Theirs stays.
  await client.query(
    `INSERT INTO canvas_connections
     SELECT * FROM jsonb_populate_recordset(NULL::canvas_connections, $1::jsonb) ON CONFLICT DO NOTHING`, [JSON.stringify(restored)])
  await client.query(
    `UPDATE document_records d SET trash = jsonb_set(d.trash, '{connections}', d.trash->'connections' || w.connections)
     FROM (SELECT id, jsonb_agg(connection) AS connections FROM jsonb_to_recordset($1::jsonb) AS x(id uuid, connection jsonb) GROUP BY id) w
     WHERE d.id = w.id`, [JSON.stringify(waiting)])
  // Keep the link to a missing Git file unless Git published that path again.
  await client.query(
    `INSERT INTO repository_sources SELECT * FROM jsonb_populate_recordset(NULL::repository_sources, $1::jsonb) ON CONFLICT DO NOTHING`,
    [JSON.stringify(documents.flatMap(({ id, trash }) => trash.source ? { ...trash.source, document_id: id } : []))])
  return 200
}

export async function purgeTrash(database: Pool) {
  const { rowCount } = await database.query(
    `DELETE FROM document_records WHERE id IN (
       SELECT id FROM document_records WHERE trashed_at < now() - $1::int * interval '24 hours'
       ORDER BY trashed_at LIMIT $2 FOR UPDATE SKIP LOCKED)`, [trashDays, trashBatchSize])
  return rowCount ?? 0
}

export function registerDocumentTrash(
  app: FastifyInstance, database: Pool, origin: string,
  requireSession: (request: FastifyRequest, reply: FastifyReply) => Promise<{ user: { id: string } } | null>,
  readProjectRole: (userId: string, projectId: string) => Promise<'view' | 'edit' | undefined>,
  notify: (projectId: string, documents: string[]) => void,
) {
  const path = '/projects/:projectId/trash'
  type Params = { projectId: string; documentId?: string }

  async function change(request: FastifyRequest<{ Params: Params }>, reply: FastifyReply,
    work: (client: PoolClient, userId: string, admin: boolean) => Promise<{ status: number; documents: string[] }>) {
    if (request.headers.origin && request.headers.origin !== origin) return reply.code(403).send({ message: 'Origin is not allowed' })
    const session = await requireSession(request, reply)
    if (!session) return reply
    const { projectId } = request.params
    if (!z.uuid().safeParse(projectId).success) return reply.code(404).send({ message: 'Project not found' })
    const result = await transaction(database, async client => {
      const access = await editProject(client, session.user.id, projectId)
      return access && work(client, session.user.id, access.admin)
    })
    if (!result) {
      const reader = await readProjectRole(session.user.id, projectId)
      return reader ? reply.code(403).send({ message: 'Edit access is required' }) : reply.code(404).send({ message: 'Project not found' })
    }
    const messages: Record<number, string> = {
      400: 'Choose up to 1,000 documents', 403: 'You can’t delete this document here', 409: 'A document changed. Refresh and retry.' }
    if (result.status !== 200) return reply.code(result.status).send({ message: messages[result.status] })
    notify(projectId, result.documents)
    return reply.code(204).send()
  }

  app.get<{ Params: Params }>(path, async (request, reply) => {
    const session = await requireSession(request, reply)
    if (!session) return reply
    const { projectId } = request.params
    const role = z.uuid().safeParse(projectId).success && await readProjectRole(session.user.id, projectId)
    if (!role) return reply.code(404).send({ message: 'Project not found' })
    if (role !== 'edit') return reply.code(403).send({ message: 'Edit access is required' })
    const { rows } = await database.query(
      `SELECT d.id, d.title, d.trashed_at AS "trashedAt", d.trashed_at + $2::int * interval '24 hours' AS "expiresAt", u.name AS "trashedBy"
       FROM document_records d LEFT JOIN "user" u ON u.id = d.trashed_by
       WHERE d.project_id = $1 AND d.trashed_at IS NOT NULL ORDER BY d.trashed_at DESC, d.title, d.id`, [projectId, trashDays])
    const { rowCount } = await database.query(
      `SELECT 1 FROM projects p JOIN workspace_memberships m USING (workspace_id)
       WHERE p.id = $1 AND m.user_id = $2 AND m.role = 'admin'`, [projectId, session.user.id])
    return { documents: rows, canDelete: !!rowCount }
  })

  app.post<{ Params: Params }>(path, (request, reply) => change(request, reply, async (client, userId) => {
    const input = selection.safeParse(request.body)
    if (!input.success) return { status: 400, documents: [] }
    const { documents } = input.data
    return { status: await trashDocuments(client, userId, request.params.projectId, documents), documents }
  }))

  app.post<{ Params: Params }>(path + '/restore', (request, reply) => change(request, reply, async client => {
    const input = selection.safeParse(request.body)
    if (!input.success) return { status: 400, documents: [] }
    const { documents } = input.data
    return { status: await restoreDocuments(client, request.params.projectId, documents), documents }
  }))

  // Only trashed documents can be deleted permanently, and only by an admin.
  app.delete<{ Params: Params }>(path + '/:documentId', (request, reply) => change(request, reply, async (client, _userId, admin) => {
    const { projectId, documentId } = request.params
    if (!admin) return { status: 403, documents: [] }
    if (!z.uuid().safeParse(documentId).success) return { status: 409, documents: [] }
    const { rowCount } = await client.query(
      'DELETE FROM document_records WHERE project_id = $1 AND id = $2 AND trashed_at IS NOT NULL', [projectId, documentId])
    return { status: rowCount ? 200 : 409, documents: [] }
  }))
}
