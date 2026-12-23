import { betterAuth } from 'better-auth'
import { fromNodeHeaders } from 'better-auth/node'
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import type { Pool } from 'pg'

export type AuthConfig = {
  setupOrigin?: string
  origin: string
  secret: string
}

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
  })

  app.get('/auth/get-session', forwardAuth)
  app.post('/auth/sign-in/email', forwardAuth)
  app.post('/auth/sign-out', forwardAuth)

  async function forwardAuth(
    request: FastifyRequest,
    reply: FastifyReply,
  ) {
    const response = await auth.handler(new Request(new URL(request.url, config.origin), {
      method: request.method,
      headers: fromNodeHeaders(request.headers),
      body: request.body === undefined ? undefined : JSON.stringify(request.body),
    }))

    for (const [name, value] of response.headers) {
      if (name !== 'set-cookie') reply.header(name, value)
    }
    const cookies = response.headers.getSetCookie()
    if (cookies.length) reply.header('set-cookie', cookies)
    return reply
      .code(response.status)
      .header('Cache-Control', 'no-store')
      .send(response.body ? await response.text() : null)
  }

  return auth
}
