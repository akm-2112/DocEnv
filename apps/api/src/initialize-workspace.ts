import { randomUUID } from 'node:crypto'
import { hashPassword } from 'better-auth/crypto'
import type { Pool, PoolClient } from 'pg'
import { createPasswordAccount } from './password-account.js'

export async function workspaceExists(database: Pool | PoolClient) {
  const result = await database.query<{ exists: boolean }>(
    'SELECT EXISTS (SELECT 1 FROM workspaces)',
  )
  return result.rows[0].exists
}

export async function initializeWorkspace(database: Pool, details: {
  workspaceName: string
  adminName: string
  email: string
  password: string
}) {
  const passwordHash = await hashPassword(details.password)
  const client = await database.connect()
  const workspaceId = randomUUID()

  try {
    await client.query('BEGIN')
    // Serialize competing setup submissions, including requests to different API processes.
    await client.query('LOCK TABLE workspaces IN SHARE ROW EXCLUSIVE MODE')
    if (await workspaceExists(client)) {
      await client.query('ROLLBACK')
      return null
    }

    await client.query('INSERT INTO workspaces (id, name) VALUES ($1, $2)', [
      workspaceId, details.workspaceName,
    ])
    const userId = await createPasswordAccount(client, { name: details.adminName, email: details.email, passwordHash })
    if (!userId) throw new Error('First admin email is already in use')
    await client.query(
      'INSERT INTO workspace_memberships (workspace_id, user_id, role) VALUES ($1, $2, $3)',
      [workspaceId, userId, 'admin'],
    )
    await client.query('COMMIT')
    return workspaceId
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }
}
