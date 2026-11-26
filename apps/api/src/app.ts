import { randomUUID } from 'node:crypto'
import Fastify, { type FastifyReply, type FastifyRequest } from 'fastify'
import { fromNodeHeaders } from 'better-auth/node'
import { Pool } from 'pg'
import { registerAuth, type AuthConfig } from './auth.js'
import { registerSetup } from './setup.js'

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
    return result.rows[0].workspace_id
  }

  app.get('/health', async () => {
    return { status: 'ok' }
  })

  app.get('/projects', async (request, reply) => {
    try {
      const workspaceId = await requireAdminWorkspace(request, reply)
      if (!workspaceId) return reply
      const result = await database.query<{ id: string; name: string }>(
        'SELECT id, name FROM projects WHERE workspace_id = $1 ORDER BY name, id',
        [workspaceId],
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
      const workspaceId = await requireAdminWorkspace(request, reply)
      if (!workspaceId) return reply
      const rawName = request.body?.name
      const name = typeof rawName === 'string' ? rawName.trim() : ''
      if (!name) {
        return reply.code(400).send({ message: 'Project name is required' })
      }
      const result = await database.query<{ id: string; name: string }>(
        'INSERT INTO projects (id, name, workspace_id) VALUES ($1, $2, $3) RETURNING id, name',
        [randomUUID(), name, workspaceId],
      )
      return reply.code(201).send(result.rows[0])
    } catch (error) {
      request.log.error(error, 'Could not save project')
      return reply.code(500).send({ message: 'Could not save project' })
    }
  })

  return app
}
