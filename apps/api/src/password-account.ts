import { randomUUID } from 'node:crypto'
import type { PoolClient } from 'pg'

export async function createPasswordAccount(client: PoolClient, details: {
  name: string
  email: string
  passwordHash: string
}) {
  const userId = randomUUID()
  const user = await client.query(
    `INSERT INTO "user" (id, name, email, "emailVerified", "createdAt", "updatedAt")
     VALUES ($1, $2, $3, false, now(), now())
     ON CONFLICT (email) DO NOTHING RETURNING id`,
    [userId, details.name, details.email],
  )
  if (!user.rowCount) return null

  // Better Auth looks up password accounts by the credential provider and user ID.
  await client.query(
    `INSERT INTO account (id, "accountId", "providerId", "userId", password, "createdAt", "updatedAt")
     VALUES ($1, $2, 'credential', $2, $3, now(), now())`,
    [randomUUID(), userId, details.passwordHash],
  )
  return userId
}

export async function endAccess(client: PoolClient, userId: string) {
  await client.query('UPDATE personal_access_tokens SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL', [userId])
  await client.query('DELETE FROM session WHERE "userId" = $1', [userId])
}
