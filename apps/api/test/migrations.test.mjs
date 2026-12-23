import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import test from 'node:test'
import { Client } from 'pg'
import { loadMigrations, migrate } from '../dist/migrations.js'

test('migrations serialize, roll back a failed upgrade and refuse untracked or changed history',
  { skip: !process.env.TEST_DATABASE_URL }, async t => {
    const schema = 'migration_' + randomUUID().replaceAll('-', '')
    const clients = [1, 2].map(() => new Client({ connectionString: process.env.TEST_DATABASE_URL }))
    const [a, b] = clients
    await Promise.all(clients.map(c => c.connect()))
    t.after(async () => {
      try { await a.query('DROP SCHEMA IF EXISTS ' + schema + ' CASCADE') }
      finally { await Promise.all(clients.map(c => c.end())) }
    })
    await a.query('CREATE SCHEMA ' + schema)
    for (const client of clients) await client.query('SET search_path TO ' + schema)
    const files = await loadMigrations()
    await a.query('CREATE TABLE legacy(id int)')
    await assert.rejects(migrate(a, files), /Untracked/)
    await a.query('DROP TABLE legacy')
    const previous = files.slice(0, -1)
    const results = await Promise.all(clients.map(c => migrate(c, previous)))
    assert.deepEqual(results.sort((x, y) => x - y), [0, previous.length])
    const broken = { name: 'broken.sql', checksum: 'broken', sql: 'SELECT 1/0' }
    await assert.rejects(migrate(a, [...files, broken]), /broken.sql/)
    const count = async () => (await a.query('SELECT count(*)::int AS n FROM docenv_migrations')).rows[0].n
    assert.equal(await count(), previous.length)
    assert.equal(await migrate(a, files), 1)
    assert.equal(await migrate(b, files), 0)
    await assert.rejects(migrate(a, previous), /history mismatch/)
    await assert.rejects(migrate(a, [{ ...files[0], checksum: 'changed' }, ...files.slice(1)]), /history mismatch/)
    assert.equal(await count(), files.length)
  })
