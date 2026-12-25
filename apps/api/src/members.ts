import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import type { Pool, PoolClient } from 'pg'
import { z } from 'zod'
import { transaction } from './revision-storage.js'

const workspaceChange = z.union([
  z.strictObject({ role: z.enum(['admin', 'member']) }),
  z.strictObject({ active: z.literal(false) }),
  // Choose which former projects come back.
  z.strictObject({ active: z.literal(true), projects: z.array(z.uuid().toLowerCase()).max(1000) }),
])
const access = z.strictObject({ role: z.enum(['view', 'edit']) })
type Refusal = { status: 400 | 403 | 404 | 409; message: string }
const missing: Refusal = { status: 404, message: 'This person is no longer available. Refresh and retry.' }
const adminOnly: Refusal = { status: 403, message: 'Workspace admin access is required' }

// Sessions and credentials end on both changes, so nothing created in between survives.
async function endAccess(client: PoolClient, userId: string) {
  await client.query('UPDATE personal_access_tokens SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL', [userId])
  await client.query('DELETE FROM session WHERE "userId" = $1', [userId])
}

export function registerMembers(
  app: FastifyInstance, database: Pool, origin: string,
  requireSession: (request: FastifyRequest, reply: FastifyReply) => Promise<{ user: { id: string } } | null>,
  readProjectRole: (userId: string, projectId: string) => Promise<'view' | 'edit' | undefined>,
  // Close the streams of people who lost access. Refresh the project if one is given.
  accessChanged: (projectId?: string) => void,
) {
  async function membership(userId: string) {
    const { rows } = await database.query<{ workspace_id: string; role: 'admin' | 'member' }>(
      'SELECT workspace_id, role FROM workspace_memberships WHERE user_id = $1', [userId])
    return rows.length === 1 ? rows[0] : undefined
  }

  async function authorizeChange(request: FastifyRequest, reply: FastifyReply) {
    if (request.headers.origin && request.headers.origin !== origin) {
      reply.code(403).send({ message: 'Origin is not allowed' })
      return null
    }
    return requireSession(request, reply)
  }

  app.get('/workspace/members', async (request, reply) => {
    const session = await requireSession(request, reply)
    if (!session) return reply
    const member = await membership(session.user.id)
    if (!member) return reply.code(404).send({ message: 'Workspace not found' })
    const canManage = member.role === 'admin'
    const { rows } = await database.query(
      `SELECT u.id, u.name, u.email, r.role, u."createdAt" AS "joinedAt", r.deactivated_at IS NULL AS active
         ${canManage ? `, COALESCE((SELECT json_agg(json_build_object('id', p.id, 'name', p.name, 'role', g.role) ORDER BY p.name, p.id)
           FROM project_access_grants g JOIN projects p ON p.id = g.project_id
           WHERE g.user_id = r.user_id AND g.workspace_id = r.workspace_id), '[]') AS projects` : ''}
       FROM membership_records r JOIN "user" u ON u.id = r.user_id
       WHERE r.workspace_id = $1 AND ($2 OR r.deactivated_at IS NULL)
       ORDER BY r.deactivated_at IS NOT NULL, lower(u.name), u.id`, [member.workspace_id, canManage])
    return { canManage, members: rows }
  })

  app.patch<{ Params: { userId: string } }>('/workspace/members/:userId', async (request, reply) => {
    const session = await authorizeChange(request, reply)
    if (!session) return reply
    const input = workspaceChange.safeParse(request.body)
    if (!input.success) return reply.code(400).send({ message: 'Check the change and try again' })
    const change = input.data
    const { userId } = request.params
    const actor = await membership(session.user.id)
    if (actor?.role !== 'admin') return reply.code(adminOnly.status).send(adminOnly)
    // Someone else always stays an admin, because nobody can change their own role.
    if (userId === session.user.id) return reply.code(409).send({ message: 'Ask another admin to change your own account' })

    const refusal = await transaction(database, async (client): Promise<Refusal | undefined> => {
      const { rows: [known] } = await client.query('SELECT 1 FROM membership_records WHERE workspace_id = $1 AND user_id = $2', [actor.workspace_id, userId])
      if (!known) return missing
      // Agent writes lock the token first, then the membership. Keep that order.
      if ('active' in change) await endAccess(client, userId)
      const { rows: locked } = await client.query<{ user_id: string; role: string; active: boolean }>(
        `SELECT user_id, role, deactivated_at IS NULL AS active FROM membership_records
         WHERE workspace_id = $1 AND user_id = ANY($2) ORDER BY user_id FOR UPDATE`, [actor.workspace_id, [session.user.id, userId]])
      const [self, target] = [session.user.id, userId].map(id => locked.find(row => row.user_id === id))
      // Another admin may have demoted this one a moment ago.
      if (!self?.active || self.role !== 'admin') throw adminOnly
      if (!target) throw missing
      // Links from a former admin could let them back in under another email.
      if ('active' in change ? !change.active : change.role === 'member') await client.query(
        'UPDATE project_invites SET revoked_at = now() WHERE issued_by = $1 AND redeemed_at IS NULL AND revoked_at IS NULL', [userId])
      if ('role' in change) {
        if (!target.active) return missing
        await client.query('UPDATE membership_records SET role = $3 WHERE workspace_id = $1 AND user_id = $2', [actor.workspace_id, userId, change.role])
        return
      }
      if (target.active === change.active) throw { status: 409, message: 'Someone already made this change' } satisfies Refusal
      if (change.active) await client.query(
        'DELETE FROM project_access_grants WHERE workspace_id = $1 AND user_id = $2 AND project_id <> ALL($3::uuid[])', [actor.workspace_id, userId, change.projects])
      // Come back as a member. An admin role is assigned again on purpose.
      await client.query(
        `UPDATE membership_records SET deactivated_at = CASE WHEN $3 THEN NULL ELSE now() END, role = CASE WHEN $3 THEN 'member' ELSE role END
         WHERE workspace_id = $1 AND user_id = $2`, [actor.workspace_id, userId, change.active])
    }).catch((error: unknown) => {
      if (error === adminOnly || error === missing || (error as Refusal)?.status === 409) return error as Refusal
      throw error
    })
    if (refusal) return reply.code(refusal.status).send({ message: refusal.message })
    request.log.info({ event: 'role' in change ? 'member.role' : change.active ? 'member.reactivated' : 'member.deactivated',
      actor: session.user.id, target: userId, ...('role' in change && { role: change.role }) }, 'Workspace member changed')
    accessChanged()
    return reply.code(204).send()
  })

  type Params = { projectId: string; userId: string }
  app.get<{ Params: Params }>('/projects/:projectId/members', async (request, reply) => {
    const session = await requireSession(request, reply)
    if (!session) return reply
    const { projectId } = request.params
    if (!z.uuid().safeParse(projectId).success || !await readProjectRole(session.user.id, projectId)) {
      return reply.code(404).send({ message: 'Project not found' })
    }
    const { rows } = await database.query(
      `SELECT p.name AS project, u.id, u.name, u.email, m.role = 'admin' AS admin, g.role
       FROM projects p JOIN workspace_memberships m ON m.workspace_id = p.workspace_id JOIN "user" u ON u.id = m.user_id
       LEFT JOIN project_access_grants g ON g.project_id = p.id AND g.user_id = m.user_id AND g.workspace_id = m.workspace_id
       WHERE p.id = $1 ORDER BY lower(u.name), u.id`, [projectId])
    const canManage = rows.some(row => row.id === session.user.id && row.admin)
    const people = rows.map(({ project: _, ...person }) => person)
    const members = people.filter(person => person.admin || person.role)
    // Only admins may see who is not in the project.
    return { name: rows[0].project, canManage, members, others: canManage ? people.filter(person => !person.role && !person.admin) : [] }
  })

  async function changeAccess(request: FastifyRequest<{ Params: Params }>, reply: FastifyReply, role: 'view' | 'edit' | null) {
    const session = await authorizeChange(request, reply)
    if (!session) return reply
    const { projectId, userId } = request.params
    if (!z.uuid().safeParse(projectId).success) return reply.code(404).send({ message: 'Project not found' })
    const refusal = await transaction(database, async (client): Promise<Refusal | undefined> => {
      const { rows } = await client.query<{ user_id: string; role: string; workspace_id: string }>(
        `SELECT m.user_id, m.role, m.workspace_id FROM workspace_memberships m JOIN projects p USING (workspace_id)
         WHERE p.id = $1 AND m.user_id = ANY($2) ORDER BY m.user_id FOR SHARE OF m`, [projectId, [session.user.id, userId]])
      const self = rows.find(row => row.user_id === session.user.id)
      if (self?.role !== 'admin') return adminOnly
      if (!rows.some(row => row.user_id === userId)) return missing
      if (role) await client.query(
        `INSERT INTO project_access_grants (project_id, workspace_id, user_id, role) VALUES ($1, $2, $3, $4)
         ON CONFLICT (project_id, user_id) DO UPDATE SET role = EXCLUDED.role`, [projectId, self.workspace_id, userId, role])
      else {
        const { rowCount } = await client.query('DELETE FROM project_access_grants WHERE project_id = $1 AND user_id = $2', [projectId, userId])
        if (!rowCount) return missing
      }
    })
    if (refusal) {
      if (refusal === adminOnly && !await readProjectRole(session.user.id, projectId)) return reply.code(404).send({ message: 'Project not found' })
      return reply.code(refusal.status).send({ message: refusal.message })
    }
    request.log.info({ event: role ? 'project.access' : 'project.removed', actor: session.user.id, target: userId, projectId, ...(role && { role }) }, 'Project access changed')
    accessChanged(projectId)
    return reply.code(204).send()
  }

  const path = '/projects/:projectId/members/:userId'
  app.put<{ Params: Params }>(path, async (request, reply) => {
    const input = access.safeParse(request.body)
    if (!input.success) return reply.code(400).send({ message: 'Choose View or Edit' })
    return changeAccess(request, reply, input.data.role)
  })
  app.delete<{ Params: Params }>(path, (request, reply) => changeAccess(request, reply, null))
}
