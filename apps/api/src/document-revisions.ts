import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import type { Pool } from 'pg'
import { restoreRevision } from './revision-restore.js'
import { z } from 'zod'
import { captureRevision, revisionMetadata, stateFields, transaction } from './revision-storage.js'

const params = z.object({ projectId: z.uuid(), documentId: z.uuid() })
const checkpoint = z.object({ name: z.string().trim().min(1).max(120).regex(/^[^\u0000\r\n]+$/) }).strict()
const base = '/projects/:projectId/documents/:documentId/revisions'

export function registerDocumentRevisions(
  app: FastifyInstance, database: Pool, origin: string, accessSql: string,
  requireSession: (request: FastifyRequest, reply: FastifyReply) => Promise<{ user: { id: string } } | null>,
  notify: (projectId: string, documentId: string) => void,
) {
  const available = `d.project_id = $2 AND d.id = $3 AND EXISTS (SELECT 1 ${accessSql} AND p.id = $2)`
  const missing = { message: 'Project, document or revision not found' }

  app.post(base, async (request, reply) => {
    if (request.headers.origin && request.headers.origin !== origin) {
      return reply.code(403).send({ message: 'Origin is not allowed' })
    }
    const session = await requireSession(request, reply)
    if (!session) return reply
    const ids = params.safeParse(request.params)
    if (!ids.success) return reply.code(404).send(missing)
    const body = checkpoint.safeParse(request.body)
    if (!body.success) return reply.code(400).send({ message: 'Enter a checkpoint name of 1–120 characters' })

    const { projectId, documentId } = ids.data
    const result = await transaction(database, async client => {
      const { rows: [doc] } = await client.query(
        `SELECT ${stateFields}, access.role FROM documents d
         JOIN LATERAL (SELECT COALESCE(g.role, 'view') AS role ${accessSql} AND p.id = $2) access ON true
         WHERE d.project_id = $2 AND d.id = $3 FOR UPDATE OF d`,
        [session.user.id, projectId, documentId],
      )
      if (!doc) return { status: 404, body: missing }
      if (doc.role !== 'edit') return { status: 403, body: { message: 'Edit access is required' } }
      const revision = await captureRevision(client, doc, { name: body.data.name, userId: session.user.id })
      return { status: 201, body: revision }
    })
    return reply.code(result.status).send(result.body)
  })

  app.post(base + '/:revisionId/restore', async (request, reply) => {
    if (request.headers.origin && request.headers.origin !== origin) return reply.code(403).send({ message: 'Origin is not allowed' })
    const session = await requireSession(request, reply)
    if (!session) return reply
    const ids = params.extend({ revisionId: z.uuid() }).safeParse(request.params)
    if (!ids.success) return reply.code(404).send(missing)
    const body = z.object({ visualsOnly: z.boolean().default(false), expectedLiveVersion: z.string().regex(/^\d{1,19}$/) }).strict().safeParse(request.body)
    if (!body.success) return reply.code(400).send({ message: 'A preview version is required' })
    const { projectId, documentId, revisionId } = ids.data
    const result = await transaction(database, client => restoreRevision(
      client, accessSql, session.user.id, projectId, documentId, revisionId, body.data.expectedLiveVersion, body.data.visualsOnly,
    ))
    if (result.status === 201) notify(projectId, documentId)
    return reply.code(result.status).send(result.body)
  })

  app.get(base, async (request, reply) => {
    const session = await requireSession(request, reply)
    if (!session) return reply
    const ids = params.safeParse(request.params)
    if (!ids.success) return reply.code(404).send(missing)
    const query = z.object({ before: z.coerce.number().int().positive().optional() }).safeParse(request.query)
    if (!query.success) return reply.code(400).send({ message: 'Invalid revision cursor' })
    const { projectId, documentId } = ids.data
    const { rows } = await database.query(
      `SELECT ${revisionMetadata}, u.name AS "authorName",
         ARRAY(SELECT person.name FROM unnest(r.contributor_ids) WITH ORDINALITY AS contributor(id, pos)
               LEFT JOIN "user" person ON person.id = contributor.id ORDER BY contributor.pos) AS "contributorNames"
       FROM documents d
       LEFT JOIN document_revisions r ON r.document_id = d.id AND ($4::bigint IS NULL OR r.revision_number < $4)
       LEFT JOIN "user" u ON u.id = r.created_by
       WHERE ${available} ORDER BY r.revision_number DESC LIMIT 51`,
      [session.user.id, projectId, documentId, query.data.before ?? null],
    )
    if (!rows.length) return reply.code(404).send(missing)
    return { revisions: rows[0].id ? rows.slice(0, 50) : [], hasMore: rows.length > 50 }
  })

  app.get(base + '/:revisionId', async (request, reply) => {
    const session = await requireSession(request, reply)
    if (!session) return reply
    const ids = params.extend({ revisionId: z.uuid() }).safeParse(request.params)
    if (!ids.success) return reply.code(404).send(missing)
    const { projectId, documentId, revisionId } = ids.data
    const { rows: [revision] } = await database.query(
      `SELECT ${revisionMetadata}, r.snapshot, r.format_version AS "formatVersion"
       FROM documents d JOIN document_revisions r ON r.document_id = d.id
       WHERE ${available} AND r.id = $4`,
      [session.user.id, projectId, documentId, revisionId],
    )
    if (!revision) return reply.code(404).send(missing)
    return { ...revision, snapshot: revision.snapshot.toString('base64') }
  })
}
