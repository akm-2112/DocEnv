// Prints a one-time reset link. Whoever can run this already controls the database.
import { Pool } from 'pg'
import { createResetLink } from './password-reset.js'

const [email] = process.argv.slice(2)
if (!process.env.DATABASE_URL) throw new Error('Set DATABASE_URL to the DocEnv PostgreSQL database')
const origin = new URL(process.env.APP_ORIGIN || 'http://127.0.0.1:5173').origin
const database = new Pool({ connectionString: process.env.DATABASE_URL })

try {
  const { rows: [user] } = await database.query<{ id: string }>('SELECT id FROM "user" WHERE email = $1', [email?.trim().toLowerCase()])
  const link = user && await createResetLink(database, origin, user.id, null)
  if (link) {
    console.log(`Open this link within 15 minutes. It works once.\n${link.url}`)
  } else {
    const { rows } = await database.query<{ email: string }>(
      `SELECT u.email FROM workspace_memberships m JOIN "user" u ON u.id = m.user_id WHERE m.role = 'admin' ORDER BY u.email`)
    console.error(`${email ? 'No active account uses that email.' : 'Add the email of the account to recover.'} Workspace admins: ${rows.map(row => row.email).join(', ') || 'none'}`)
    process.exitCode = 1
  }
} finally {
  await database.end()
}
