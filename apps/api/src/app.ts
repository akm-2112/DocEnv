import { randomUUID } from 'node:crypto'
import Fastify from 'fastify'
import { Pool } from 'pg'
import { registerSetup } from './setup.js'

export function createApp(databaseUrl: string) {
  const app = Fastify({ logger: true })
  const database = new Pool({ connectionString: databaseUrl })

  database.on('error', (error) => {
    app.log.error(error, 'Idle database connection failed')
  })

  app.addHook('onClose', async () => {
    await database.end()
  })

  registerSetup(app, database)

  app.get('/health', async () => {
    return { status: 'ok' }
  })

  app.get('/projects', async (request, reply) => {
    try {
      const result = await database.query<{ id: string; name: string }>(
        'SELECT id, name FROM projects ORDER BY name, id',
      )
      return { projects: result.rows }
    } catch (error) {
      request.log.error(error, 'Could not list projects')
      return reply.code(500).send({ message: 'Could not list projects' })
    }
  })

  app.post<{ Body: { name?: unknown } | null }>('/projects', async (request, reply) => {
    const rawName = request.body?.name
    const name = typeof rawName === 'string' ? rawName.trim() : ''

    if (!name) {
      return reply.code(400).send({ message: 'Project name is required' })
    }

    try {
      const result = await database.query<{ id: string; name: string }>(
        'INSERT INTO projects (id, name) VALUES ($1, $2) RETURNING id, name',
        [randomUUID(), name],
      )
      return reply.code(201).send(result.rows[0])
    } catch (error) {
      request.log.error(error, 'Could not save project')
      return reply.code(500).send({ message: 'Could not save project' })
    }
  })

  return app
}
