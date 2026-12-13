import { randomUUID } from 'node:crypto'
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import type { Pool } from 'pg'
import { z } from 'zod'
import { initialDocumentState } from './document-collaboration.js'

const params = z.object({ projectId: z.uuid(), documentId: z.uuid() })
const checkpoint = z.object({ name: z.string().trim().min(1).max(120).regex(/^[^\u0000\r\n]+$/) }).strict()
const base = '/projects/:projectId/documents/:documentId/revisions'
const metadata = `r.id, r.revision_number AS "revisionNumber", r.live_version AS "liveVersion",
  r.title, r.name, r.source, r.created_at AS "createdAt", r.created_by AS "createdBy"`

export function registerDocumentRevisions(
  app: FastifyInstance, database: Pool, origin: string, accessSql: string,
  requireSession: (request: FastifyRequest, reply: FastifyReply) => Promise<{ user: { id: string } } | null>,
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
    const client = await database.connect()
    try {
      await client.query('BEGIN')
      // Serialize checkpoint numbering with live saves. Only snapshot server-owned state.
      const { rows: [doc] } = await client.query(
        `SELECT d.content, d.collaboration_state, access.role FROM documents d
         JOIN LATERAL (SELECT COALESCE(g.role, 'view') AS role ${accessSql} AND p.id = $2) access ON true
         WHERE d.project_id = $2 AND d.id = $3 FOR UPDATE OF d`,
        [session.user.id, projectId, documentId],
      )
      if (!doc || doc.role !== 'edit') {
        await client.query('ROLLBACK')
        return doc ? reply.code(403).send({ message: 'Edit access is required' }) : reply.code(404).send(missing)
      }
      const snapshot = doc.collaboration_state ?? initialDocumentState(doc.content)
      const { rows: [revision] } = await client.query(
        `WITH current_document AS (
           UPDATE documents SET revision_number = revision_number + 1 WHERE id = $1
           RETURNING id, revision_number, live_version, title
         )
         INSERT INTO document_revisions AS r
           (id, document_id, revision_number, live_version, title, snapshot, source, name, created_by)
         SELECT $2, id, revision_number, live_version, title, $3, 'manual', $4, $5 FROM current_document
         RETURNING ${metadata}`,
        [documentId, randomUUID(), snapshot, body.data.name, session.user.id],
      )
      await client.query('COMMIT')
      return reply.code(201).send(revision)
    } catch (error) {
      await client.query('ROLLBACK')
      throw error
    } finally {
      client.release()
    }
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
      `SELECT ${metadata}, u.name AS "authorName"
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
      `SELECT ${metadata}, r.snapshot, r.format_version AS "formatVersion"
       FROM documents d JOIN document_revisions r ON r.document_id = d.id
       WHERE ${available} AND r.id = $4`,
      [session.user.id, projectId, documentId, revisionId],
    )
    if (!revision) return reply.code(404).send(missing)
    return { ...revision, snapshot: revision.snapshot.toString('base64') }
  })
}
