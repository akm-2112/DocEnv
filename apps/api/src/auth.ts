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

  // Pass the reply its headers and cookies. The caller decides what body to send.
  async function callAuth(request: FastifyRequest, reply: FastifyReply, path: string, body: unknown) {
    const response = await auth.handler(new Request(new URL(path, config.origin), {
      method: request.method,
      headers: fromNodeHeaders(request.headers),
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
