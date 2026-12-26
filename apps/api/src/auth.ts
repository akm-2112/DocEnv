import { betterAuth } from 'better-auth'
import { APIError } from 'better-auth/api'
import { fromNodeHeaders } from 'better-auth/node'
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import type { Pool } from 'pg'

export type AuthConfig = {
  setupOrigin?: string
  origin: string
  // Proxies between visitors and this server. Each adds one X-Forwarded-For address.
  proxyHops?: number
  secret: string
}

// Set on every request below, so a visitor cannot send their own.
const clientAddress = 'x-docenv-client-address'

export function registerAuth(app: FastifyInstance, database: Pool, config: AuthConfig) {
  const auth = betterAuth({
    baseURL: config.origin,
    basePath: '/auth',
    secret: config.secret,
    database,
    emailAndPassword: {
      enabled: true,
      disableSignUp: true,
      minPasswordLength: 12,
      maxPasswordLength: 128,
    },
    // Sign-in attempts are counted per visitor.
    advanced: { ipAddress: { ipAddressHeaders: [clientAddress] } },
    databaseHooks: {
      session: {
        create: {
          // Runs after the password is verified, so it reveals nothing to a stranger.
          before: async ({ userId }) => {
            const { rows: [member] } = await database.query(
              'SELECT bool_and(deactivated_at IS NOT NULL) AS blocked FROM membership_records WHERE user_id = $1', [userId])
            if (member?.blocked) throw new APIError('FORBIDDEN', { code: 'ACCOUNT_DEACTIVATED', message: 'This account is deactivated' })
            // The address is only for counting attempts. Do not keep it.
            return { data: { ipAddress: '' } }
          },
        },
      },
    },
  })

  app.get('/auth/get-session', forwardAuth)
  app.post('/auth/sign-in/email', async (request, reply) => {
    // Name the configured address, so a visitor at localhost or an old domain can fix it.
    if (request.headers.origin && request.headers.origin !== config.origin) {
      return reply.code(403).header('Cache-Control', 'no-store').send({ code: 'WRONG_ADDRESS', address: config.origin })
    }
    return forwardAuth(request, reply)
  })
  app.post('/auth/sign-out', forwardAuth)

  // Pass the reply its headers and cookies. The caller decides what body to send.
  async function callAuth(request: FastifyRequest, reply: FastifyReply, path: string, body: unknown) {
    const headers = fromNodeHeaders(request.headers)
    headers.set(clientAddress, request.ip)
    const response = await auth.handler(new Request(new URL(path, config.origin), {
      method: request.method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    }))
    const cookies = response.headers.getSetCookie()
    if (cookies.length) reply.header('set-cookie', cookies)
    reply.header('Cache-Control', 'no-store')
    return response
  }

  async function forwardAuth(request: FastifyRequest, reply: FastifyReply) {
    const response = await callAuth(request, reply, request.url, request.body)
    for (const [name, value] of response.headers) {
      if (name !== 'set-cookie' && name !== 'cache-control') reply.header(name, value)
    }
    return reply
      .code(response.status)
      .send(response.body ? await response.text() : null)
  }

  return { auth, callAuth }
}
