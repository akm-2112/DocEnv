import { createHash, randomBytes, randomUUID } from 'node:crypto'
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import type { Pool, PoolClient } from 'pg'
import { z } from 'zod'
import { fingerprint, publicKey, registerSSHLogin } from './ssh-login.js'
import { transaction } from './revision-storage.js'

type Session = (request: FastifyRequest, reply: FastifyReply) => Promise<{ user: { id: string } } | null>
const tokenInput = z.object({
  publicKey: publicKey.optional(),
  name: z.string().trim().min(1).max(80).regex(/^[^\u0000-\u001f]+$/),
  days: z.number().int().min(1).max(365).default(30),
  projects: z.array(z.object({
    projectId: z.uuid().toLowerCase(), scope: z.enum(['none', 'read', 'write']).default('read'),
    publish: z.boolean().default(false),
  }).strict()).min(1).max(100).refine(items => new Set(items.map(item => item.projectId)).size === items.length),
}).strict()
const digest = (secret: string) => createHash('sha256').update(secret).digest()

type Grant = { projectId: string; name: string; scope: 'none' | 'read' | 'write'; policy: 'disabled' | 'direct' | 'read-only'; canPublish: boolean }
type Principal = { expiresAt: Date; tokenId: string; userId: string; projects: Grant[]; recentlyUsed: boolean }

// Never turn a bearer token into a browser session. Only opted-in handlers
// use this identity. Writers recheck access under the document lock.
export async function personalAccess(database: Pool, request: FastifyRequest, reply: FastifyReply) {
  reply.header('Cache-Control', 'no-store')
  const match = /^Bearer (docenv_pat_[A-Za-z0-9_-]{43})$/i.exec(request.headers.authorization ?? '')
  if (match) {
    const { rows: [principal] } = await database.query<Principal>(
      `SELECT t.id AS "tokenId", t.user_id AS "userId", least(t.expires_at, ssh.expires_at) AS "expiresAt",
         COALESCE(t.last_used_at > now() - interval '5 minutes', false) AS "recentlyUsed", COALESCE((
         SELECT json_agg(json_build_object('projectId', p.id, 'name', p.name,
           'scope', CASE WHEN s.scope = 'none' THEN 'none' WHEN s.scope = 'write' AND g.role = 'edit' THEN 'write' ELSE 'read' END,
           'canPublish', s.publish AND COALESCE(g.role = 'edit', false), 'policy', p.ai_policy) ORDER BY p.name, p.id)
         FROM personal_token_projects s JOIN projects p ON p.id = s.project_id
         JOIN workspace_memberships m ON m.workspace_id = p.workspace_id AND m.user_id = t.user_id
         LEFT JOIN project_access_grants g ON g.project_id = p.id AND g.workspace_id = m.workspace_id AND g.user_id = m.user_id
         WHERE s.token_id = t.id AND (m.role = 'admin' OR g.role IS NOT NULL)
       ), '[]') AS projects
       FROM personal_access_tokens t
       LEFT JOIN ssh_sessions ssh ON ssh.grant_id = t.id AND ssh.digest = $1 AND ssh.expires_at > now()
       WHERE (t.digest = $1 OR ssh.digest IS NOT NULL) AND t.revoked_at IS NULL AND t.expires_at > now()`,
      [digest(match[1])],
    )
    if (principal) {
      // Skip a row that a section update holds. The next request records the use.
      if (!principal.recentlyUsed) await database.query(
        `UPDATE personal_access_tokens SET last_used_at = now()
         WHERE id = (SELECT id FROM personal_access_tokens WHERE id = $1 FOR NO KEY UPDATE SKIP LOCKED)`, [principal.tokenId])
      return principal
    }
  }
  reply.header('WWW-Authenticate', 'Bearer').code(401).send({ message: 'Invalid or expired access token' })
  return null
}

export function aiAccess(grant: Grant, documentPolicy = 'inherit') {
  if (grant.policy === 'disabled' || grant.scope === 'none') return 'disabled'
  return grant.scope === 'write' && grant.policy === 'direct' && documentPolicy === 'inherit' ? 'write' : 'read'
}

export function registerPersonalTokens(app: FastifyInstance, database: Pool, origin: string,
  projectAccess: string, requireSession: Session) {
  registerSSHLogin(app, database, origin)
  // CLI identity is bearer-only, even when a browser cookie is present.
  app.get('/whoami', async (request, reply) => {
    const principal = await personalAccess(database, request, reply)
    if (!principal) return reply
    const { rows: [identity] } = await database.query(
      `SELECT u.id, u.name, t.expires_at AS "expiresAt"
       FROM personal_access_tokens t JOIN "user" u ON u.id = t.user_id
       WHERE t.id = $1 AND t.revoked_at IS NULL AND t.expires_at > now()`,
      [principal.tokenId],
    )
    if (!identity) return reply.header('WWW-Authenticate', 'Bearer').code(401).send({ message: 'Invalid or expired access token' })
    return { ...identity, expiresAt: principal.expiresAt }
  })

  const base = '/personal-access-tokens'
  app.get(base, async (request, reply) => {
    const session = await requireSession(request, reply)
    if (!session) return reply
    const result = await database.query(
      `SELECT t.id, t.name, t.ssh_key, t.created_at AS "createdAt", t.expires_at AS "expiresAt", t.last_used_at AS "lastUsedAt",
         t.expires_at <= now() AS expired, COALESCE((
           SELECT json_agg(json_build_object('projectId', s.project_id, 'scope', s.scope, 'publish', s.publish) ORDER BY s.project_id)
           FROM personal_token_projects s WHERE s.token_id = t.id
         ), '[]') AS projects
       FROM personal_access_tokens t WHERE t.user_id = $1 AND t.revoked_at IS NULL ORDER BY t.created_at DESC`,
      [session.user.id],
    )
    return { tokens: result.rows.map(({ ssh_key, ...item }) => ({
      ...item, fingerprint: ssh_key ? fingerprint(ssh_key) : undefined,
    })) }
  })

  app.post(base, async (request, reply) => {
    if (request.headers.origin && request.headers.origin !== origin) return reply.code(403).send({ message: 'Origin is not allowed' })
    const session = await requireSession(request, reply)
    if (!session) return reply
    const input = tokenInput.safeParse(request.body)
    if (!input.success) return reply.code(400).send({ message: 'Check the name, expiration and project scopes.' })
    const { name, days, projects, publicKey: key } = input.data
    const id = randomUUID()
    const secret = key ? undefined : 'docenv_pat_' + randomBytes(32).toString('base64url')
    const token = await transaction(database, async client => {
      const allowed = await client.query(
        `SELECT p.id, g.role ${projectAccess} AND p.id = ANY($2::uuid[])`,
        [session.user.id, projects.map(item => item.projectId)],
      )
      if (!projects.every(item => allowed.rows.some(row =>
        row.id === item.projectId && ((item.scope !== 'write' && !item.publish) || row.role === 'edit')))) return null
      const { rows: [created] } = await client.query(
        `INSERT INTO personal_access_tokens(id, user_id, name, digest, expires_at, ssh_key)
         VALUES ($1, $2, $3, $4, now() + make_interval(days => $5), $6)
         ON CONFLICT DO NOTHING
         RETURNING id, name, created_at AS "createdAt", expires_at AS "expiresAt"`,
        [id, session.user.id, name, secret ? digest(secret) : null, days, key ?? null],
      )
      if (!created) return undefined
      await client.query(
        `INSERT INTO personal_token_projects(token_id, project_id, scope, publish)
         SELECT $1, * FROM unnest($2::uuid[], $3::text[], $4::boolean[])`,
        [id, projects.map(item => item.projectId), projects.map(item => item.scope), projects.map(item => item.publish)],
      )
      return created
    })
    if (token === undefined) return reply.code(409).send({ message: 'SSH key already registered. Revoke the existing entry first.' })
    if (!token) return reply.code(403).send({ message: 'A selected project or scope is unavailable.' })
    return reply.code(201).send({ ...token, lastUsedAt: null, projects, expired: false, secret, fingerprint: key ? fingerprint(key) : undefined })
  })

  app.delete<{ Params: { id: string } }>(base + '/:id', async (request, reply) => {
    if (request.headers.origin && request.headers.origin !== origin) return reply.code(403).send({ message: 'Origin is not allowed' })
    const session = await requireSession(request, reply)
    if (!session) return reply
    const id = z.uuid().safeParse(request.params.id)
    if (!id.success) return reply.code(404).send({ message: 'Token not found' })
    const result = await database.query(
      'UPDATE personal_access_tokens SET revoked_at = now() WHERE id = $1 AND user_id = $2 AND revoked_at IS NULL',
      [id.data, session.user.id],
    )
    if (!result.rowCount) return reply.code(404).send({ message: 'Token not found' })
    return reply.code(204).send()
  })
}

export function lockWriteAccess(client: PoolClient, principal: Principal, projectId: string, operation: 'publish' | 'section') {
  return client.query(
    `SELECT 1 FROM personal_access_tokens t
     JOIN personal_token_projects s ON s.token_id = t.id
     JOIN projects p ON p.id = s.project_id
     JOIN workspace_memberships m ON m.workspace_id = p.workspace_id AND m.user_id = t.user_id
     JOIN project_access_grants g ON g.project_id = p.id AND g.user_id = m.user_id AND g.workspace_id = m.workspace_id
     WHERE t.id = $1 AND t.user_id = $2 AND p.id = $3 AND t.revoked_at IS NULL
       AND t.expires_at > clock_timestamp() AND $4::timestamptz > clock_timestamp() AND g.role = 'edit'
       AND CASE WHEN $5 = 'publish' THEN s.publish ELSE s.scope = 'write' AND p.ai_policy = 'direct' END
     FOR SHARE`, [principal.tokenId, principal.userId, projectId, principal.expiresAt, operation],
  )
}
