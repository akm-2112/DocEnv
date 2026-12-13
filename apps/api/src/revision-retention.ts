import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import type { Pool } from 'pg'
import { z } from 'zod'
import { transaction } from './revision-storage.js'

const policy = z.object({
  days: z.number().int().min(1).max(36500),
  keepLatest: z.number().int().min(1).max(1_000_000),
}).strict()
const columns = 'revision_retention_days AS days, revision_keep_latest AS "keepLatest"'
export const retentionBatchSize = 250

// Find the Nth newest revision using the document/number index. Named and
// recent revisions count toward N, including after earlier batches left gaps.
const candidates = `
  FROM projects p
  JOIN documents d ON d.project_id = p.id
  CROSS JOIN LATERAL (
    SELECT revision_number FROM document_revisions
    WHERE document_id = d.id
    ORDER BY revision_number DESC OFFSET ($3::int - 1) LIMIT 1
  ) boundary
  JOIN document_revisions r ON r.document_id = d.id AND r.revision_number < boundary.revision_number
  WHERE p.workspace_id = $1 AND r.name IS NULL
    AND r.created_at < now() - $2::int * interval '24 hours'`

export async function pruneRevisionBatch(database: Pool) {
  return transaction(database, async client => {
    // Keep the policy stable until this batch commits. An interrupted run
    // remains due until a final short batch marks the workspace complete.
    const { rows: [workspace] } = await client.query(
      `SELECT id, ${columns} FROM workspaces
       WHERE revision_cleanup_day IS NULL OR revision_cleanup_day < (now() AT TIME ZONE 'UTC')::date
       ORDER BY revision_cleanup_day NULLS FIRST, id LIMIT 1 FOR UPDATE SKIP LOCKED`,
    )
    if (!workspace) return null

    const { rowCount } = await client.query(
      `WITH expired AS (SELECT r.id ${candidates} LIMIT $4 FOR UPDATE OF r)
       DELETE FROM document_revisions r USING expired WHERE r.id = expired.id`,
      [workspace.id, workspace.days, workspace.keepLatest, retentionBatchSize],
    )
    if (rowCount !== retentionBatchSize) {
      await client.query(
        "UPDATE workspaces SET revision_cleanup_day = (now() AT TIME ZONE 'UTC')::date WHERE id = $1",
        [workspace.id],
      )
    }
    return rowCount
  })
}

type RequireAdmin = (request: FastifyRequest, reply: FastifyReply) => Promise<{ workspaceId: string } | undefined>

export function registerRevisionRetention(app: FastifyInstance, database: Pool, origin: string, requireAdmin: RequireAdmin) {
  const path = '/workspace/revision-retention'
  app.get(path, async (request, reply) => {
    const admin = await requireAdmin(request, reply)
    if (!admin) return reply
    const { rows } = await database.query(`SELECT ${columns} FROM workspaces WHERE id = $1`, [admin.workspaceId])
    return rows[0]
  })

  app.route({
    method: ['POST', 'PUT'],
    url: path,
    handler: async (request, reply) => {
      if (request.headers.origin && request.headers.origin !== origin) {
        return reply.code(403).send({ message: 'Origin is not allowed' })
      }
      const admin = await requireAdmin(request, reply)
      if (!admin) return reply
      const parsed = policy.safeParse(request.body)
      if (!parsed.success) return reply.code(400).send({ message: 'Invalid revision retention policy' })
      const { days, keepLatest } = parsed.data
      const args = [admin.workspaceId, days, keepLatest]
      if (request.method === 'POST') {
        const { rows } = await database.query(
          `SELECT count(*) AS count, coalesce(sum(pg_column_size(r.snapshot)), 0) AS "snapshotBytes" ${candidates}`, args,
        )
        return rows[0]
      }
      const { rows } = await database.query(
        `UPDATE workspaces SET revision_retention_days = $2, revision_keep_latest = $3
         WHERE id = $1 RETURNING ${columns}`, args,
      )
      return rows[0]
    },
  })
}
