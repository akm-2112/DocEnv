import { createHash } from 'node:crypto'
import type { Pool } from 'pg'

type InviteRole = 'view' | 'edit'

export async function redeemInvite(database: Pool, token: string, userId: string) {
  const digest = createHash('sha256').update(token).digest('hex')
  const client = await database.connect()

  try {
    await client.query('BEGIN')
    const claimed = await client.query<{ project_id: string; workspace_id: string; role: InviteRole }>(
      `UPDATE project_invites AS invite
       SET redeemed_at = clock_timestamp()
       FROM projects AS project
       WHERE invite.token_digest = $1
         AND invite.project_id = project.id
         AND project.workspace_id IS NOT NULL
         AND invite.expires_at > clock_timestamp()
         AND invite.redeemed_at IS NULL
         AND invite.revoked_at IS NULL
       RETURNING invite.project_id, project.workspace_id, invite.role`,
      [digest],
    )
    const invite = claimed.rows[0]
    if (!invite) {
      await client.query('ROLLBACK')
      return null
    }

    await client.query(
      `INSERT INTO workspace_memberships (workspace_id, user_id, role)
       VALUES ($1, $2, 'member')
       ON CONFLICT (workspace_id, user_id) DO NOTHING`,
      [invite.workspace_id, userId],
    )
    const grant = await client.query<{ role: InviteRole }>(
      `INSERT INTO project_access_grants (project_id, workspace_id, user_id, role)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (project_id, user_id) DO UPDATE SET role =
         CASE WHEN project_access_grants.role = 'edit' THEN 'edit' ELSE EXCLUDED.role END
       RETURNING role`,
      [invite.project_id, invite.workspace_id, userId, invite.role],
    )
    await client.query('COMMIT')
    return { projectId: invite.project_id, role: grant.rows[0].role }
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }
}
