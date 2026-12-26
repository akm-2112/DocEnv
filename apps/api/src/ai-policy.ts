import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import type { Pool } from 'pg'
import { z } from 'zod'

type Admin = (request: FastifyRequest, reply: FastifyReply) => Promise<{ workspaceId: string } | undefined>

export function registerAiPolicy(app: FastifyInstance, database: Pool, origin: string, requireAdmin: Admin) {
  const base = '/projects/:projectId/ai-policy'
  const missing = { message: 'Project or document not found' }
  app.get<{ Params: { projectId: string } }>(base, async (request, reply) => {
    const admin = await requireAdmin(request, reply)
    if (!admin) return reply
    const { projectId } = request.params
    if (!z.uuid().safeParse(projectId).success) return reply.code(404).send(missing)
    const { rows: [policy] } = await database.query(
      `SELECT p.ai_policy AS policy, COALESCE((
         SELECT json_agg(json_build_object('id', id, 'title', title, 'policy', ai_policy) ORDER BY title, id)
         FROM documents WHERE project_id = p.id
       ), '[]') AS documents FROM projects p WHERE p.id = $1 AND p.workspace_id = $2`,
      [projectId, admin.workspaceId],
    )
    if (!policy) return reply.code(404).send(missing)
    return policy
  })

  const setting = z.union([
    z.object({ policy: z.enum(['disabled', 'direct', 'read-only']) }).strict(),
    z.object({ documentId: z.uuid(), policy: z.enum(['inherit', 'read-only']) }).strict(),
  ])
  app.patch<{ Params: { projectId: string } }>(base, async (request, reply) => {
    if (request.headers.origin && request.headers.origin !== origin) return reply.code(403).send({ message: 'Origin is not allowed' })
    const admin = await requireAdmin(request, reply)
    if (!admin) return reply
    const { projectId } = request.params
    if (!z.uuid().safeParse(projectId).success) return reply.code(404).send(missing)
    const input = setting.safeParse(request.body)
    if (!input.success) return reply.code(400).send({ message: 'Invalid AI policy' })
    const values = [projectId, admin.workspaceId, input.data.policy]
    const result = 'documentId' in input.data
      ? await database.query(
        `UPDATE documents d SET ai_policy = $3 FROM projects p
         WHERE p.id = $1 AND p.workspace_id = $2 AND d.project_id = p.id AND d.id = $4`,
        [...values, input.data.documentId],
      )
      : await database.query('UPDATE projects SET ai_policy = $3 WHERE id = $1 AND workspace_id = $2', values)
    if (!result.rowCount) return reply.code(404).send(missing)
    return reply.code(204).send()
  })
}
