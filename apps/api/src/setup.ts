import { randomBytes, timingSafeEqual } from 'node:crypto'
import type { FastifyInstance } from 'fastify'
import type { Pool } from 'pg'
import { z } from 'zod'
import { initializeWorkspace, workspaceExists } from './initialize-workspace.js'
import { setupPage } from './setup-page.js'

type SetupBody = {
  token?: unknown
  workspaceName?: unknown
  adminName?: unknown
  email?: unknown
  password?: unknown
} | null

const emailAddress = z.email().max(254)

function readText(value: unknown) {
  return typeof value === 'string' ? value.trim() : ''
}

export function registerSetup(app: FastifyInstance, database: Pool, { origin, setupOrigin }: { origin: string; setupOrigin?: string }) {
  let setupToken: Buffer | undefined

  function matchesToken(value: unknown) {
    return setupToken !== undefined &&
      typeof value === 'string' &&
      /^[a-f0-9]{64}$/.test(value) &&
      timingSafeEqual(setupToken, Buffer.from(value, 'hex'))
  }

  app.addHook('onReady', async () => {
    if (!(await workspaceExists(database))) setupToken = randomBytes(32)
  })

  app.addHook('onListen', async () => {
    if (setupToken) {
      console.log(`DocEnv setup: ${setupOrigin ?? app.listeningOrigin}/setup#token=${setupToken.toString('hex')}`)
    }
  })

  app.get('/setup', async (_request, reply) => {
    return reply
      .header('Cache-Control', 'no-store')
      .header('Referrer-Policy', 'no-referrer')
      .type('text/html')
      .send(setupPage(origin))
  })

  app.post<{ Body: SetupBody }>('/setup/check', async (request, reply) => {
    reply.header('Cache-Control', 'no-store')
    if (!matchesToken(request.body?.token)) {
      return reply.code(403).send({ message: 'Invalid setup link' })
    }

    if (await workspaceExists(database)) {
      return reply.code(409).send({ message: 'A workspace already exists' })
    }

    return reply.code(204).send()
  })

  app.post<{ Body: SetupBody }>('/setup', async (request, reply) => {
    reply.header('Cache-Control', 'no-store')
    const body = request.body
    if (!matchesToken(body?.token)) {
      return reply.code(403).send({ message: 'Invalid setup link' })
    }

    const workspaceName = readText(body?.workspaceName)
    const adminName = readText(body?.adminName)
    const email = readText(body?.email).toLowerCase()
    const password = body?.password

    if (!workspaceName || workspaceName.length > 120 || !adminName || adminName.length > 120) {
      return reply.code(400).send({ message: 'Enter a workspace name and your name, up to 120 characters each.' })
    }
    if (!emailAddress.safeParse(email).success) {
      return reply.code(400).send({ message: 'Enter a valid email address.' })
    }
    if (typeof password !== 'string' || password.length < 12 || password.length > 128) {
      return reply.code(400).send({ message: 'Use a password between 12 and 128 characters.' })
    }

    try {
      const workspaceId = await initializeWorkspace(database, { workspaceName, adminName, email, password })
      setupToken = undefined
      if (!workspaceId) {
        return reply.code(409).send({ message: 'A workspace already exists.' })
      }
      return reply.code(201).send({ workspaceId })
    } catch (error) {
      request.log.error({ code: (error as { code?: unknown })?.code }, 'Could not complete setup')
      return reply.code(500).send({ message: 'Could not complete setup. Try again.' })
    }
  })
}
