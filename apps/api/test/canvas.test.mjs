import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import test from 'node:test'
import { Client } from 'pg'
import { loadMigrations, migrate } from '../dist/migrations.js'
import { fixture } from './fixture.mjs'

const options = { skip: !process.env.TEST_DATABASE_URL }

test('021 preserves document IDs, explicit and fallback centers, and undirected labels', options, async t => {
  const db = new Client({ connectionString: process.env.TEST_DATABASE_URL })
  await db.connect()
  const schema = 'layout_' + randomUUID().replaceAll('-', '')
  t.after(async () => {
    await db.query('DROP SCHEMA IF EXISTS ' + schema + ' CASCADE')
    await db.end()
  })
  await db.query('CREATE SCHEMA ' + schema)
  await db.query('SET search_path TO ' + schema)
  const files = await loadMigrations()
  await migrate(db, files.slice(0, 20))
  const project = randomUUID()
  const ids = Array.from({ length: 4 }, () => randomUUID()).sort()
  await db.query("INSERT INTO projects (id, name) VALUES ($1, 'Legacy')", [project])
  await db.query(`INSERT INTO documents (project_id, id, canvas_x, canvas_y) VALUES
    ($1,$2,-7,0), ($1,$3,null,null), ($1,$4,null,null), ($1,$5,null,null)`, [project, ...ids])
  await db.query("INSERT INTO canvas_connections VALUES ($1, $2, $3, 'explains')", [project, ids[0], ids[2]])
  assert.equal(await migrate(db, files.slice(0, 21)), 1)
  assert.equal(await migrate(db, files.slice(0, 21)), 0)
  const cards = await db.query('SELECT id, document_id, x, y FROM canvas_objects ORDER BY z_index')
  assert.deepEqual(cards.rows.map(r => r.id), ids)
  assert.deepEqual(cards.rows.map(r => r.document_id), ids)
  assert.deepEqual(cards.rows.map(r => [r.x,r.y]), [[-7,0],[270,0],[-270,0],[0,142]])
  const edge = await db.query('SELECT first_id, second_id, direction, label FROM canvas_connections')
  assert.deepEqual(edge.rows, [{ first_id: ids[0], second_id: ids[2], direction: 'none', label: 'explains' }])
  await db.query('DELETE FROM documents WHERE id = $1', [ids[0]])
  assert.equal((await db.query('SELECT * FROM canvas_connections')).rowCount, 0)
  assert.equal((await db.query('SELECT * FROM canvas_objects')).rowCount, 3)
})

test('canvas moves are scoped, versioned and atomic across restart', options, async t => {
  const { db, root, project, send, editor, viewer, restart } = await fixture(t)
  const other = await send(editor, 'POST', '/projects', { name: 'Other' }, 201)
  const create = (path = root) => send(editor, 'POST', path + '/documents', {}, 201)
  const a = await create(), b = await create(), outside = await create('/projects/' + other.id)
  const batch = root + '/canvas/positions'
  const one = root + '/documents/' + a.id + '/position'
  const move = ({ id, version }, x) => ({ id, version, x, y: -42 })
  const read = () => send(viewer, 'GET', root)
  await send('', 'PUT', one, move(a, 9), 401)
  await send(editor, 'PUT', one, move(a, 9), 403, 'Bearer invalid')
  await send(viewer, 'PUT', one, move(a, 9), 403)
  await send(viewer, 'PUT', batch, [move(a, 9)], 403)
  await send(editor, 'PUT', one, { x: 1, y: 2 }, 400)
  await send(editor, 'PUT', batch, [move(a, 1), move(a, 2)], 400)
  await send(editor, 'PUT', batch, [move(a, 1), move(b, 1000001)], 400)
  await send(editor, 'PUT', batch, [move(a, 1), move(outside, 3)], 404)
  await assert.rejects(db.query('INSERT INTO canvas_connections (project_id, first_id, second_id) VALUES ($1,$2,$3)',
    [project.id, ...[a.id, outside.id].sort()]), { code: '23503' })
  const competing = x => send(editor, 'PUT', one, move(a, x), [204, 409])
  const results = await Promise.all([competing(14), competing(15)])
  assert.equal(results.filter(result => result === null).length, 1)
  assert.equal(results.filter(result => result?.message?.includes('changed')).length, 1)
  const after = (await read()).documents
  assert.ok([14,15].includes(after[0].x))
  assert.notEqual(after[0].version, a.version)
  await send(editor, 'PUT', batch, [move(b, 4), move(a, 5)], 409)
  assert.deepEqual((await read()).documents, after)
  await send(editor, 'PUT', batch, [move(after[0], 30), move(b, 40)], 204)
  await restart()
  assert.deepEqual((await read()).documents.map(d => [d.x,d.y]), [[30,-42],[40,-42]])
  const preview = (await send(editor, 'GET', '/projects')).projects.find(p => p.id === project.id).preview
  assert.deepEqual(preview.cards.map(c => c.x), [30,40])
})

test('stale label and deletion cannot overwrite or remove a recreated edge', options, async t => {
  const { root, send, editor, viewer } = await fixture(t)
  const create = () => send(editor, 'POST', root + '/documents', {}, 201)
  const a = await create(), b = await create()
  const edge = root + '/connections/' + b.id + '/' + a.id
  const read = async () => (await send(viewer, 'GET', root)).connections[0]
  await send(viewer, 'PUT', edge, {}, 403)
  await send(editor, 'PUT', edge, {}, 204)
  const first = await read()
  const original = edge + '?version=' + first.version
  await send(editor, 'PATCH', original, { label: 'calls' }, 204)
  await send(editor, 'PATCH', original, { label: 'lost update' }, 409)
  await send(editor, 'DELETE', original, undefined, 409)
  const changed = await read()
  assert.equal(changed.label, 'calls')
  assert.equal(changed.id, first.id)
  const current = edge + '?version=' + changed.version
  await send(viewer, 'DELETE', current, undefined, 403)
  await send(editor, 'DELETE', current, undefined, 204)
  await send(editor, 'PUT', edge, {}, 204)
  await send(editor, 'DELETE', current, undefined, 409)
  assert.notEqual((await read()).id, first.id)
})
