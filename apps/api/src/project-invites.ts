import { createHash, randomBytes, randomUUID } from 'node:crypto'
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import type { Pool } from 'pg'
import { z } from 'zod'

type ProjectParams = { projectId: string }
type InviteParams = ProjectParams & { inviteId: string }
type Invite = { id: string; role: 'view' | 'edit'; expiresAt: Date }
type RequireAdminWorkspace = (request: FastifyRequest, reply: FastifyReply) =>
  Promise<{ workspaceId: string; userId: string } | undefined>

const id = z.uuid()

function newInviteToken() {
  const secret = randomBytes(32).toString('base64url')
  return { secret, digest: createHash('sha256').update(secret).digest('hex') }
}

export function registerProjectInvites(app: FastifyInstance, database: Pool, origin: string, requireAdmin: RequireAdminWorkspace) {
  async function authorizeChange(request: FastifyRequest, reply: FastifyReply) {
    if (request.headers.origin && request.headers.origin !== origin) {
      reply.code(403).send({ message: 'Origin is not allowed' })
      return
    }
    return requireAdmin(request, reply)
  }

  function withLink(invite: Invite, secret: string) {
    const url = new URL('/invite', origin)
    url.hash = new URLSearchParams({ token: secret }).toString()
    return { ...invite, url: url.href }
  }

  app.post<{ Params: ProjectParams; Body: { role?: unknown } | null }>('/projects/:projectId/invites', async (request, reply) => {
    try {
      const admin = await authorizeChange(request, reply)
      if (!admin) return reply
      const { projectId } = request.params
      const role = request.body?.role
      if (!id.safeParse(projectId).success) return reply.code(400).send({ message: 'Invalid project ID' })
      if (role !== 'view' && role !== 'edit') {
        return reply.code(400).send({ message: 'Invite role must be view or edit' })
      }

      const { secret, digest } = newInviteToken()
      const result = await database.query<Invite>(
        `INSERT INTO project_invites (id, project_id, issued_by, role, token_digest)
         SELECT $1, id, $2, $3, $4 FROM projects WHERE id = $5 AND workspace_id = $6
         RETURNING id, role, expires_at AS "expiresAt"`,
        [randomUUID(), admin.userId, role, digest, projectId, admin.workspaceId],
      )
      const invite = result.rows[0]
      if (!invite) return reply.code(404).send({ message: 'Project not found' })
      return reply.code(201).send(withLink(invite, secret))
    } catch (error) {
      request.log.error({ code: (error as { code?: unknown })?.code }, 'Could not create invite')
      return reply.code(500).send({ message: 'Could not create invite' })
    }
  })

  app.get<{ Params: ProjectParams }>('/projects/:projectId/invites', async (request, reply) => {
    try {
      const admin = await requireAdmin(request, reply)
      if (!admin) return reply
      const { projectId } = request.params
      if (!id.safeParse(projectId).success) return reply.code(400).send({ message: 'Invalid project ID' })

      const result = await database.query<Invite | { id: null }>(
        `SELECT invite.id, invite.role, invite.expires_at AS "expiresAt"
         FROM projects AS project
         LEFT JOIN project_invites AS invite ON invite.project_id = project.id
           AND invite.redeemed_at IS NULL AND invite.revoked_at IS NULL AND invite.expires_at > clock_timestamp()
         WHERE project.id = $1 AND project.workspace_id = $2
         ORDER BY invite.created_at DESC, invite.id`,
        [projectId, admin.workspaceId],
      )
      if (!result.rows.length) return reply.code(404).send({ message: 'Project not found' })
      return { invites: result.rows.filter((invite) => invite.id !== null) }
    } catch (error) {
      request.log.error({ code: (error as { code?: unknown })?.code }, 'Could not list invites')
      return reply.code(500).send({ message: 'Could not list invites' })
    }
  })

  app.delete<{ Params: InviteParams }>('/projects/:projectId/invites/:inviteId', async (request, reply) => {
    try {
      const admin = await authorizeChange(request, reply)
      if (!admin) return reply
      const { projectId, inviteId } = request.params
      if (!id.safeParse(projectId).success || !id.safeParse(inviteId).success) {
        return reply.code(400).send({ message: 'Invalid project or invite ID' })
      }

      const result = await database.query(
        `UPDATE project_invites AS invite
         SET revoked_at = clock_timestamp()
         FROM projects AS project
         WHERE invite.id = $1 AND invite.project_id = project.id
           AND project.id = $2 AND project.workspace_id = $3
           AND invite.redeemed_at IS NULL AND invite.revoked_at IS NULL AND invite.expires_at > clock_timestamp()`,
        [inviteId, projectId, admin.workspaceId],
      )
      if (!result.rowCount) return reply.code(404).send({ message: 'This invite is no longer available' })
      return reply.code(204).send()
    } catch (error) {
      request.log.error({ code: (error as { code?: unknown })?.code }, 'Could not revoke invite')
      return reply.code(500).send({ message: 'Could not revoke invite' })
    }
  })

  app.post<{ Params: InviteParams }>('/projects/:projectId/invites/:inviteId/replace', async (request, reply) => {
    try {
      const admin = await authorizeChange(request, reply)
      if (!admin) return reply
      const { projectId, inviteId } = request.params
      if (!id.safeParse(projectId).success || !id.safeParse(inviteId).success) {
        return reply.code(400).send({ message: 'Invalid project or invite ID' })
      }

      const { secret, digest } = newInviteToken()
      const result = await database.query<Invite>(
        `WITH revoked AS (
           UPDATE project_invites AS invite
           SET revoked_at = clock_timestamp()
           FROM projects AS project
           WHERE invite.id = $1 AND invite.project_id = project.id
             AND project.id = $2 AND project.workspace_id = $3
             AND invite.redeemed_at IS NULL AND invite.revoked_at IS NULL AND invite.expires_at > clock_timestamp()
           RETURNING invite.project_id, invite.role
         )
         INSERT INTO project_invites (id, project_id, issued_by, role, token_digest)
         SELECT $4, project_id, $5, role, $6 FROM revoked
         RETURNING id, role, expires_at AS "expiresAt"`,
        [inviteId, projectId, admin.workspaceId, randomUUID(), admin.userId, digest],
      )
      const invite = result.rows[0]
      if (!invite) return reply.code(404).send({ message: 'This invite is no longer available' })
      return reply.code(201).send(withLink(invite, secret))
    } catch (error) {
      request.log.error({ code: (error as { code?: unknown })?.code }, 'Could not replace invite')
      return reply.code(500).send({ message: 'Could not replace invite' })
    }
  })
}
