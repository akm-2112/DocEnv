import { createHash, randomBytes, randomUUID } from 'node:crypto'
import Fastify, { type FastifyReply, type FastifyRequest } from 'fastify'
import { fromNodeHeaders } from 'better-auth/node'
import { Pool } from 'pg'
import { z } from 'zod'
import { registerAuth, type AuthConfig } from './auth.js'
import { registerSetup } from './setup.js'

const projectIdSchema = z.uuid()

export function createApp(databaseUrl: string, authConfig: AuthConfig) {
  const app = Fastify({ logger: true })
  const database = new Pool({ connectionString: databaseUrl })

  database.on('error', (error) => {
    app.log.error(error, 'Idle database connection failed')
  })

  app.addHook('onClose', async () => {
    await database.end()
  })

  registerSetup(app, database)
  const auth = registerAuth(app, database, authConfig)

  async function requireAdminWorkspace(request: FastifyRequest, reply: FastifyReply) {
    reply.header('Cache-Control', 'no-store')
    const session = await auth.api.getSession({ headers: fromNodeHeaders(request.headers) })
    if (!session) {
      reply.code(401).send({ message: 'Sign in to continue' })
      return
    }

    const result = await database.query<{ workspace_id: string }>(
      "SELECT workspace_id FROM workspace_memberships WHERE user_id = $1 AND role = 'admin'",
      [session.user.id],
    )
    if (result.rows.length !== 1) {
      reply.code(403).send({ message: 'Workspace admin access is required' })
      return
    }
    return { workspaceId: result.rows[0].workspace_id, userId: session.user.id }
  }

  app.get('/health', async () => {
    return { status: 'ok' }
  })

  app.get('/projects', async (request, reply) => {
    try {
      const admin = await requireAdminWorkspace(request, reply)
      if (!admin) return reply
      const result = await database.query<{ id: string; name: string }>(
        'SELECT id, name FROM projects WHERE workspace_id = $1 ORDER BY name, id',
        [admin.workspaceId],
      )
      return { projects: result.rows }
    } catch (error) {
      request.log.error(error, 'Could not list projects')
      return reply.code(500).send({ message: 'Could not list projects' })
    }
  })

  app.post<{ Body: { name?: unknown } | null }>('/projects', async (request, reply) => {
    try {
      if (request.headers.origin && request.headers.origin !== authConfig.origin) {
        return reply.code(403).send({ message: 'Origin is not allowed' })
      }
      const admin = await requireAdminWorkspace(request, reply)
      if (!admin) return reply
      const rawName = request.body?.name
      const name = typeof rawName === 'string' ? rawName.trim() : ''
      if (!name) {
        return reply.code(400).send({ message: 'Project name is required' })
      }
      const result = await database.query<{ id: string; name: string }>(
        'INSERT INTO projects (id, name, workspace_id) VALUES ($1, $2, $3) RETURNING id, name',
        [randomUUID(), name, admin.workspaceId],
      )
      return reply.code(201).send(result.rows[0])
    } catch (error) {
      request.log.error(error, 'Could not save project')
      return reply.code(500).send({ message: 'Could not save project' })
    }
  })

  app.post<{ Params: { projectId: string }; Body: { role?: unknown } | null }>(
    '/projects/:projectId/invites',
    async (request, reply) => {
      try {
        if (request.headers.origin && request.headers.origin !== authConfig.origin) {
          return reply.code(403).send({ message: 'Origin is not allowed' })
        }
        const admin = await requireAdminWorkspace(request, reply)
        if (!admin) return reply

        const { projectId } = request.params
        const role = request.body?.role
        if (!projectIdSchema.safeParse(projectId).success) {
          return reply.code(400).send({ message: 'Invalid project ID' })
        }
        if (role !== 'view' && role !== 'edit') {
          return reply.code(400).send({ message: 'Invite role must be view or edit' })
        }

        const secret = randomBytes(32).toString('base64url')
        const digest = createHash('sha256').update(secret).digest('hex')
        const result = await database.query<{ id: string; expires_at: Date }>(
          `INSERT INTO project_invites (id, project_id, issued_by, role, token_digest)
           SELECT $1, id, $2, $3, $4
           FROM projects WHERE id = $5 AND workspace_id = $6
           RETURNING id, expires_at`,
          [randomUUID(), admin.userId, role, digest, projectId, admin.workspaceId],
        )
        const invite = result.rows[0]
        if (!invite) return reply.code(404).send({ message: 'Project not found' })

        const url = new URL('/invite', authConfig.origin)
        url.hash = new URLSearchParams({ token: secret }).toString()
        return reply.code(201).send({ id: invite.id, role, expiresAt: invite.expires_at, url: url.href })
      } catch (error) {
        request.log.error({ code: (error as { code?: unknown })?.code }, 'Could not create invite')
        return reply.code(500).send({ message: 'Could not create invite' })
      }
    },
  )

  return app
}
