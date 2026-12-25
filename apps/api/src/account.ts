import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import type { Pool } from 'pg'
import { z } from 'zod'

const profile = z.strictObject({ name: z.string().trim().min(1).max(120).regex(/^[^\u0000-\u001f\u007f]+$/) })
const passwords = z.strictObject({ currentPassword: z.string().min(1).max(128), newPassword: z.string().min(12).max(128) })
type Session = { user: { id: string }; session: { id: string } }

export function registerAccount(
  app: FastifyInstance, database: Pool, origin: string,
  requireSession: (request: FastifyRequest, reply: FastifyReply) => Promise<Session | null>,
  callAuth: (request: FastifyRequest, reply: FastifyReply, path: string, body: object) => Promise<Response>,
) {
  async function authorizeChange(request: FastifyRequest, reply: FastifyReply) {
    if (request.headers.origin && request.headers.origin !== origin) {
      reply.code(403).send({ message: 'Origin is not allowed' })
      return null
    }
    return requireSession(request, reply)
  }

  app.get('/account', async (request, reply) => {
    const session = await requireSession(request, reply)
    if (!session) return reply
    const { rows: [account] } = await database.query(
      `SELECT u.name, u.email, u."createdAt" AS "joinedAt",
         EXISTS (SELECT 1 FROM workspace_memberships m WHERE m.user_id = u.id AND m.role = 'admin') AS admin,
         (SELECT count(*)::int FROM session s WHERE s."userId" = u.id AND s.id <> $2 AND s."expiresAt" > now()) AS "otherSessions"
       FROM "user" u WHERE u.id = $1`, [session.user.id, session.session.id])
    return account
  })

  app.patch('/account', async (request, reply) => {
    const session = await authorizeChange(request, reply)
    if (!session) return reply
    const input = profile.safeParse(request.body)
    if (!input.success) return reply.code(400).send({ message: 'Enter a name of up to 120 characters' })
    await database.query('UPDATE "user" SET name = $2, "updatedAt" = now() WHERE id = $1', [session.user.id, input.data.name])
    return { name: input.data.name }
  })

  // Every other session ends and this browser gets a new one, so a copied cookie stops working.
  app.post('/account/password', async (request, reply) => {
    const session = await authorizeChange(request, reply)
    if (!session) return reply
    const input = passwords.safeParse(request.body)
    if (!input.success) return reply.code(400).send({ message: 'Use a new password of 12–128 characters' })
    if (input.data.currentPassword === input.data.newPassword) {
      return reply.code(400).send({ message: 'Choose a password that differs from the current one' })
    }
    // The response body holds the new session token, so it stays on the server.
    const response = await callAuth(request, reply, '/auth/change-password', { ...input.data, revokeOtherSessions: true })
    if (response.ok) {
      await database.query('DELETE FROM password_resets WHERE user_id = $1', [session.user.id])
      return reply.code(204).send()
    }
    if (response.status === 429) return reply.code(429).send({ message: 'Too many attempts. Wait a few seconds and try again.' })
    const { code } = await response.json().catch(() => ({})) as { code?: string }
    if (code === 'INVALID_PASSWORD') return reply.code(400).send({ message: 'Your current password is incorrect' })
    request.log.error({ status: response.status, code }, 'Could not change password')
    return reply.code(500).send({ message: 'Could not change your password' })
  })

  app.delete('/account/sessions', async (request, reply) => {
    const session = await authorizeChange(request, reply)
    if (!session) return reply
    await database.query('DELETE FROM session WHERE "userId" = $1 AND id <> $2', [session.user.id, session.session.id])
    return reply.code(204).send()
  })
}
