import { createHash, randomBytes } from 'node:crypto'
import { hashPassword } from 'better-auth/crypto'
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import type { Pool } from 'pg'
import { z } from 'zod'
import { endAccess } from './password-account.js'
import { transaction } from './revision-storage.js'

const token = z.string().regex(/^[a-zA-Z0-9_-]{43}$/)
const check = z.strictObject({ token })
const redemption = z.strictObject({ token, password: z.string().min(12).max(128) })
const digest = (secret: string) => createHash('sha256').update(secret).digest('hex')
const unavailable = { message: 'This reset link has expired or was already used' }

// Read these conditions again when the link is used. The person or the admin
// who made it may have changed role since.
const resettable = `r.deactivated_at IS NULL AND r.role = 'member' AND NOT r.was_admin`
const usable = `reset.token_digest = $1 AND reset.expires_at > clock_timestamp() AND EXISTS (
  SELECT 1 FROM membership_records r WHERE r.user_id = reset.user_id AND r.deactivated_at IS NULL
    AND (reset.issued_by IS NULL OR (${resettable} AND EXISTS (
      SELECT 1 FROM workspace_memberships admin
      WHERE admin.workspace_id = r.workspace_id AND admin.user_id = reset.issued_by AND admin.role = 'admin'))))`

export async function createResetLink(database: Pool, origin: string, userId: string, issuedBy: string | null) {
  const secret = randomBytes(32).toString('base64url')
  const { rows: [reset] } = await database.query<{ expiresAt: Date }>(
    `INSERT INTO password_resets AS reset (user_id, issued_by, token_digest)
     SELECT r.user_id, $2, $3 FROM membership_records r
     WHERE r.user_id = $1 AND r.deactivated_at IS NULL AND ($2::text IS NULL OR (${resettable} AND EXISTS (
       SELECT 1 FROM workspace_memberships admin
       WHERE admin.workspace_id = r.workspace_id AND admin.user_id = $2 AND admin.role = 'admin')))
     ON CONFLICT (user_id) DO UPDATE SET issued_by = EXCLUDED.issued_by, token_digest = EXCLUDED.token_digest, expires_at = EXCLUDED.expires_at
     RETURNING expires_at AS "expiresAt"`, [userId, issuedBy, digest(secret)])
  if (!reset) return null
  const url = new URL('/reset', origin)
  url.hash = new URLSearchParams({ token: secret }).toString()
  return { url: url.href, expiresAt: reset.expiresAt }
}

export function registerPasswordReset(
  app: FastifyInstance, database: Pool, origin: string,
  requireAdmin: (request: FastifyRequest, reply: FastifyReply) => Promise<{ workspaceId: string; userId: string } | undefined>,
  accessChanged: () => void,
) {
  function allowed(request: FastifyRequest, reply: FastifyReply) {
    reply.header('Cache-Control', 'no-store')
    if (!request.headers.origin || request.headers.origin === origin) return true
    reply.code(403).send({ message: 'Origin is not allowed' })
    return false
  }

  app.post<{ Params: { userId: string } }>('/workspace/members/:userId/password-reset', async (request, reply) => {
    if (!allowed(request, reply)) return reply
    const admin = await requireAdmin(request, reply)
    if (!admin) return reply
    const { userId } = request.params
    const link = await createResetLink(database, origin, userId, admin.userId)
    if (!link) return reply.code(409).send({ message: 'Only an active member can get a reset link. Recover an admin or former admin on the server.' })
    request.log.info({ event: 'password.reset-link', actor: admin.userId, target: userId }, 'Password reset link created')
    return reply.code(201).send(link)
  })

  app.post('/password-resets/check', async (request, reply) => {
    if (!allowed(request, reply)) return reply
    const input = check.safeParse(request.body)
    const { rows: [person] } = input.success ? await database.query(
      `SELECT u.name, u.email FROM password_resets reset JOIN "user" u ON u.id = reset.user_id WHERE ${usable}`, [digest(input.data.token)]) : { rows: [] }
    return person ?? reply.code(404).send(unavailable)
  })

  app.post('/password-resets/redeem', async (request, reply) => {
    if (!allowed(request, reply)) return reply
    const input = redemption.safeParse(request.body)
    if (!input.success) return reply.code(400).send({ message: 'Use a new password of 12–128 characters' })
    const secret = digest(input.data.token)
    // Hashing is slow on purpose. Refuse a bad link before it.
    if (!(await database.query(`SELECT 1 FROM password_resets reset WHERE ${usable}`, [secret])).rowCount) return reply.code(404).send(unavailable)
    const password = await hashPassword(input.data.password)
    const userId = await transaction(database, async client => {
      const { rows: [reset] } = await client.query<{ user_id: string }>(
        `DELETE FROM password_resets reset WHERE ${usable} RETURNING user_id`, [secret])
      if (!reset) return null
      await client.query(
        `UPDATE account SET password = $2, "updatedAt" = now() WHERE "userId" = $1 AND "providerId" = 'credential'`, [reset.user_id, password])
      // Whoever knew the old password may have made tokens too.
      await endAccess(client, reset.user_id)
      return reset.user_id
    })
    if (!userId) return reply.code(404).send(unavailable)
    request.log.info({ event: 'password.reset', target: userId }, 'Password reset')
    accessChanged()
    return reply.code(204).send()
  })
}
