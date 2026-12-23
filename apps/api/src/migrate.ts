import { Client } from 'pg'
import { loadMigrations, migrate } from './migrations.js'

if (!process.env.DATABASE_URL) throw new Error('Set DATABASE_URL before running migrations')
const client = new Client({ connectionString: process.env.DATABASE_URL })
try {
  await client.connect()
  const files = await loadMigrations()
  const applied = await migrate(client, files)
  console.log('DocEnv migrations applied: %d of %d', applied, files.length)
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Migration failed')
  process.exitCode = 1
} finally {
  await client.end()
}
