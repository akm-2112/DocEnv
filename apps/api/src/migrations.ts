import { createHash } from 'node:crypto'
import { readdir, readFile } from 'node:fs/promises'
import type { Client } from 'pg'

const directory = new URL('../migrations/', import.meta.url)

export async function loadMigrations() {
  const names = (await readdir(directory)).filter(name => name.endsWith('.sql')).sort()
  if (!names.length) throw new Error('No migrations found')
  return Promise.all(names.map(async (name, index) => {
    if (!/^\d{3}_[a-z0-9_]+\.sql$/.test(name) || Number(name.slice(0, 3)) !== index + 1) {
      throw new Error('Unexpected migration sequence at ' + name)
    }
    const source = (await readFile(new URL(name, directory), 'utf8')).replaceAll('\r\n', '\n')
    // Older scripts also run directly via psql. The runner owns the outer transaction.
    const sql = source.replace(/^(?:\s*--[^\n]*\n)*\s*BEGIN;([\s\S]*)COMMIT;\s*$/i, '$1')
    if (/^\s*(?:BEGIN|COMMIT|ROLLBACK)\s*;/im.test(sql)) throw new Error('Unexpected transaction in ' + name)
    return { name, sql, checksum: createHash('sha256').update(source).digest('hex') }
  }))
}

export async function migrate(client: Client, files: Awaited<ReturnType<typeof loadMigrations>>) {
  await client.query('BEGIN')
  try {
    await client.query("SELECT pg_advisory_xact_lock(hashtext('docenv.migrations'))")
    await client.query(`CREATE TABLE IF NOT EXISTS docenv_migrations (
      name text PRIMARY KEY, checksum text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now()
    )`)
    const { rows } = await client.query('SELECT name, checksum FROM docenv_migrations ORDER BY name')
    if (!rows.length) {
      const existing = await client.query(`SELECT 1 FROM pg_tables WHERE schemaname = current_schema()
        AND tablename <> 'docenv_migrations' LIMIT 1`)
      if (existing.rowCount) throw new Error('Untracked database. Use an empty schema or restore a tracked backup.')
    }
    rows.forEach((row, i) => {
      if (files[i]?.name !== row.name || files[i].checksum !== row.checksum) {
        throw new Error('Migration history mismatch at ' + row.name)
      }
    })
    const pending = files.slice(rows.length)
    for (const file of pending) {
      try {
        await client.query(file.sql)
        await client.query('INSERT INTO docenv_migrations (name, checksum) VALUES ($1, $2)', [file.name, file.checksum])
      } catch (cause) {
        throw new Error('Failed to apply ' + file.name, { cause })
      }
    }
    await client.query('COMMIT')
    return pending.length
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  }
}
