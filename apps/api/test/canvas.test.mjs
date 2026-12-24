import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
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

const arrow = (first, second, patch) => ({ first, second, direction: 'forward', route: 'straight', label: null,
  style: { color: 'neutral', stroke: 'solid', weight: 2 }, ...patch })

test('023 keeps existing lines, labels and versions undirected', options, async t => {
  const db = new Client({ connectionString: process.env.TEST_DATABASE_URL })
  await db.connect()
  const schema = 'arrows_' + randomUUID().replaceAll('-', '')
  t.after(async () => {
    await db.query('DROP SCHEMA IF EXISTS ' + schema + ' CASCADE')
    await db.end()
  })
  await db.query('CREATE SCHEMA ' + schema)
  await db.query('SET search_path TO ' + schema)
  const files = await loadMigrations()
  await migrate(db, files.slice(0, 22))
  const project = randomUUID(), ids = [randomUUID(), randomUUID()].sort()
  await db.query("INSERT INTO projects (id, name) VALUES ($1, 'Existing')", [project])
  await db.query('INSERT INTO documents (project_id, id) VALUES ($1,$2), ($1,$3)', [project, ...ids])
  await db.query("INSERT INTO canvas_objects (project_id,id,kind,document_id,x,y) VALUES ($1,$2,'document',$2,0,0), ($1,$3,'document',$3,9,9)", [project, ...ids])
  await db.query("INSERT INTO canvas_connections (project_id, first_id, second_id, label) VALUES ($1,$2,$3,'explains')", [project, ...ids])
  const before = (await db.query('SELECT id, version, first_id, second_id, label, direction FROM canvas_connections')).rows
  assert.equal(await migrate(db, files.slice(0, 23)), 1)
  const { rows } = await db.query('SELECT id, version, first_id, second_id, label, direction FROM canvas_connections')
  assert.deepEqual(rows, before)
  assert.equal(rows[0].direction, 'none')
  const insert = values => db.query('INSERT INTO canvas_connections (project_id, first_id, first_x, first_y, second_id, second_x, second_y) VALUES ($1,$2,$3,$4,$5,$6,$7)', [project, ...values])
  await assert.rejects(insert([ids[1], null, null, ids[0], null, null]), { code: '23505' })
  await assert.rejects(insert([null, 4, null, ids[0], null, null]), { code: '23514' })
  await assert.rejects(insert([ids[0], 4, 4, null, 5, 5]), { code: '23514' })
  await db.query('DELETE FROM documents WHERE id = $1', [ids[0]])
  assert.equal((await db.query('SELECT * FROM canvas_connections')).rowCount, 0)
})

test('arrows attach, detach, validate and reject stale or duplicate changes', options, async t => {
  const f = await fixture(t)
  const { root, send, editor, viewer } = f
  const url = root + '/canvas/drawings'
  const create = (path = root) => send(editor, 'POST', path + '/documents', {}, 201)
  const a = await create(), b = await create()
  const read = async () => (await send(viewer, 'GET', root)).connections
  const write = (connections, status = 204) => send(editor, 'PUT', url, { drawings: [], connections }, status)
  const id = randomUUID()
  const add = { id, version: null, connection: arrow({ id: b.id }, { id: a.id }) }
  await send(viewer, 'PUT', url, { drawings: [], connections: [add] }, 403)
  await send('', 'PUT', url, { drawings: [], connections: [add] }, 401)
  for (const patch of [{ second: { id: b.id } }, { second: { x: 1.5, y: 0 } }, { second: { id: a.id, x: 1, y: 1 } },
    { direction: 'up' }, { route: 'curve' }, { label: 'a\nb' }, { label: 'x'.repeat(121) },
    { style: { color: 'url(x)', stroke: 'solid', weight: 2 } }]) {
    await write([{ ...add, connection: { ...add.connection, ...patch } }], 400)
  }
  await send(editor, 'PUT', url, { drawings: [], connections: [] }, 400)
  await write([add])
  const [first] = await read()
  assert.deepEqual([first.first, first.second, first.direction], [{ id: b.id }, { id: a.id }, 'forward'])
  await write([{ ...add, id: randomUUID(), connection: arrow({ id: a.id }, { id: b.id }) }], 409)
  const other = await send(editor, 'POST', '/projects', { name: 'Other' }, 201)
  const outside = await create('/projects/' + other.id)
  await write([{ ...add, id: randomUUID(), connection: arrow({ id: a.id }, { id: outside.id }) }], 409)
  const edit = { id, version: first.version, connection: arrow({ id: b.id }, { x: -40, y: 90 }, { route: 'elbow', direction: 'both', label: ' calls ' }) }
  await write([edit])
  await write([{ ...edit, connection: { ...edit.connection, label: 'lost update' } }], 409)
  await write([{ id, version: first.version, connection: null }], 409)
  await f.restart()
  const [saved] = await read()
  assert.deepEqual([saved.second, saved.route, saved.direction, saved.label], [{ x: -40, y: 90 }, 'elbow', 'both', 'calls'])
  assert.deepEqual((await send(editor, 'GET', '/projects')).projects.find(p => p.id === f.project.id).preview.connections, [])
  await send(viewer, 'PUT', url, { drawings: [], connections: [{ id, version: saved.version, connection: null }] }, 403)
  await write([{ id, version: saved.version, connection: null }])
  assert.deepEqual(await read(), [])
})

test('drawings and their arrows are removed and restored together', options, async t => {
  const { root, send, editor, viewer } = await fixture(t)
  const url = root + '/canvas/drawings'
  const doc = await send(editor, 'POST', root + '/documents', {}, 201)
  const style = { color: 'blue', fill: 'soft', stroke: 'solid', weight: 2, size: 18, bold: false, align: 'center' }
  const shape = { id: randomUUID(), version: null, drawing: { kind: 'rectangle', label: '', x: 0, y: 0, width: 90, height: 90, zIndex: 0, style } }
  const line = { id: randomUUID(), version: null, connection: arrow({ id: doc.id }, { id: shape.id }, { label: 'uses' }) }
  const both = { drawings: [shape], connections: [line] }
  const read = () => send(viewer, 'GET', root)
  const write = (body, status = 204) => send(editor, 'PUT', url, body, status)
  await write({ drawings: [], connections: [line] }, 409)
  await write(both)
  const { drawings: [d], connections: [c] } = await read()
  const removal = { id: d.id, version: d.version, drawing: null }
  await write([removal], 409)
  await write({ drawings: [removal], connections: [{ id: c.id, version: randomUUID(), connection: null }] }, 409)
  assert.equal((await read()).drawings.length, 1)
  await write({ drawings: [removal], connections: [{ id: c.id, version: c.version, connection: null }] })
  assert.deepEqual([(await read()).drawings, (await read()).connections], [[], []])
  await write(both)
  const restored = await read()
  assert.deepEqual([restored.connections[0].label, restored.connections[0].second], ['uses', { id: shape.id }])
  await write({ drawings: [], connections: [{ ...line, id: randomUUID(), connection: arrow({ x: 0, y: 0 }, { id: randomUUID() }) }] }, 409)
})

test('resize and undo use exact write versions and preserve automatic sizing', options, async t => {
  const f = await fixture(t)
  const create = () => f.send(f.editor, 'POST', f.root + '/documents', {}, 201)
  const a = await create(), b = await create()
  const url = f.root + '/canvas/positions'
  const request = (url, payload, method = 'PUT') => f.app.inject({
    url, method, payload, headers: { cookie: f.editor, prefer: 'return=representation' },
  })
  const resize = { ...a, width: 300, height: 130 }
  await f.send(f.viewer, 'PUT', url, [resize], 403)
  for (const width of [undefined, null, 159, 4097, 300.5]) {
    await f.send(f.editor, 'PUT', url, [{ ...resize, width }], 400)
  }
  const result = await request(url, [resize, { ...b, height: 160, width: 310 }])
  assert.equal(result.statusCode, 200)
  const versions = new Map(result.json().versions.map(v => [v.id, v.version]))
  await f.restart()
  const read = async () => (await f.send(f.viewer, 'GET', f.root)).documents
  const [saved, other] = await read()
  assert.equal(saved.version, versions.get(a.id))
  assert.equal(other.version, versions.get(b.id))
  assert.deepEqual([saved.width, saved.height, other.width], [300, 130, 310])
  await f.send(f.editor, 'PUT', url, [a, { ...b, version: other.version }], 409)
  assert.deepEqual((await read())[1], other)
  await f.send(f.editor, 'PUT', url, [{ ...a, version: saved.version }], 204)
  assert.equal((await read())[0].width, null)
})

test('drawings persist, validate styles, protect cards and reject stale batches', options, async t => {
  const f = await fixture(t)
  const { send, editor, viewer, root } = f
  const url = root + '/canvas/drawings'
  const read = async () => (await send(viewer, 'GET', root)).drawings
  const card = await send(editor, 'POST', root + '/documents', {}, 201)
  const style = { color: 'blue', fill: 'soft', stroke: 'dotted', weight: 2, size: 18, bold: true, align: 'center' }
  const rows = ['rectangle','ellipse','text'].map((kind, zIndex) => ({
    id: randomUUID(), version: null, drawing: { kind, label: 'API\nစာ', x: 180 * zIndex, y: 45,
      width: 100, height: 64, zIndex, style },
  }))
  const write = (changes, status = 204) => send(editor, 'PUT', url, changes, status)
  await send(viewer, 'PUT', url, rows, 403)
  await send('', 'PUT', url, rows, 401)
  await send(editor, 'PUT', url, rows, 403, 'Bearer invalid')
  for (const patch of [{ kind: 'document' }, { kind: 'text', label: ' ' }, { style: { ...style, color: 'url(x)' } },
    { label: 'x'.repeat(4001) }, { width: 0 }, { style: { ...style, weight: 5 } }]) {
    await write([{ ...rows[0], drawing: { ...rows[0].drawing, ...patch } }], 400)
  }
  await write([{ id: card.id, version: card.version, drawing: null }], 404)
  await write(rows)
  await write(rows, 409)
  await f.restart()
  const saved = await read()
  assert.deepEqual(saved.map(({ version, id, frameId, ...drawing }) => ({ id, drawing, version: null })), rows)
  const changes = saved.map(({ id, version }, i) => ({ id, version, drawing: { ...rows[i].drawing, style: { ...style, fill: 'solid' } } }))
  await write([changes[0]])
  await write(changes, 409)
  assert.equal((await read())[1].style.fill, 'soft')
  const other = await send(editor, 'POST', '/projects', { name: 'Other' }, 201)
  await send(editor, 'PUT', '/projects/' + other.id + '/canvas/drawings', [changes[1]], 409)
  await send(editor, 'PUT', root + '/canvas/positions', [{ ...saved[1], width: 48, height: 48 }, { ...card, x: 91 }], 204)
  assert.equal((await read())[1].height, 48)
  const remove = (await read()).map(({ id, version }) => ({ id, version, drawing: null }))
  await write(remove)
  await write(remove, 409)
  assert.deepEqual(await read(), [])
  assert.equal((await send(viewer, 'GET', root)).documents[0].id, card.id)
})

test('frames keep members through moves, removal and undo without changing documents', options, async t => {
  const f = await fixture(t)
  const { root, send, editor, viewer, db } = f
  const url = root + '/canvas/drawings', batch = root + '/canvas/positions'
  const style = { color: 'blue', fill: 'soft', stroke: 'solid', weight: 2, size: 18, bold: false, align: 'left' }
  const create = (body = {}) => send(editor, 'POST', root + '/documents', body, 201)
  const a = await create(), b = await create()
  const id = randomUUID()
  const frame = { id, version: null, drawing: { kind: 'frame', label: 'Backend', x: 0, y: 0, width: 5000, height: 900, zIndex: 0, style } }
  const write = (body, status = 204) => send(editor, 'PUT', url, { connections: [], ...body }, status)
  const read = () => send(viewer, 'GET', root)
  const move = ({ id, version, x, y }, patch) => ({ id, version, x, y, ...patch })
  await send(viewer, 'PUT', url, { drawings: [frame], connections: [] }, 403)
  for (const patch of [{ label: ' ' }, { label: 'a\nb' }, { label: 'x'.repeat(121) }, { width: 20001 }, { frameId: randomUUID() }]) {
    await write({ drawings: [{ ...frame, drawing: { ...frame.drawing, ...patch } }] }, 400)
  }
  // A stale member leaves no half-made frame behind.
  await write({ drawings: [frame], moves: [move(a, { version: randomUUID(), frameId: id })] }, 409)
  assert.deepEqual((await read()).drawings, [])
  await write({ drawings: [frame], moves: [move(a, { frameId: id })] })
  let state = await read()
  assert.deepEqual(state.documents.map(d => d.frameId), [id, null])
  assert.equal(state.drawings[0].kind, 'frame')

  const [box] = state.drawings, [first, second] = state.documents
  await send(editor, 'PUT', batch, [move(box, { x: 40 }), move(first, { x: first.x + 40 })], 204)
  assert.equal((await read()).documents[0].frameId, id)
  await send(editor, 'PUT', batch, [move(second, { frameId: first.id })], 409)
  await send(editor, 'PUT', batch, [move(second, { width: 4097, height: 100 })], 400)
  state = await read()
  await send(editor, 'PUT', batch, [move(state.drawings[0], { frameId: id })], 400)
  await send(editor, 'PUT', batch, [move(second, { frameId: id })], 204)

  // Removing the frame must account for every member, including a teammate's.
  state = await read()
  const removal = { id, version: state.drawings[0].version, drawing: null }
  await write({ drawings: [removal], moves: [move(state.documents[0], { frameId: null })] }, 409)
  await write({ drawings: [removal], moves: state.documents.map(d => move(d, { frameId: null })) })
  state = await read()
  assert.deepEqual(state.drawings, [])
  assert.deepEqual(state.documents.map(d => [d.id, d.frameId]), [[a.id, null], [b.id, null]])
  await write({ drawings: [frame], moves: state.documents.map(d => move(d, { frameId: id })) })
  await f.restart()
  assert.deepEqual((await read()).documents.map(d => d.frameId), [id, id])

  const viewport = { x: 0, y: 0, width: 900, height: 700 }
  assert.equal((await create({ viewport })).frameId, id)
  const outside = await create()
  assert.equal(outside.frameId, null)
  assert.ok(Math.abs(outside.y) > 450 || Math.abs(outside.x) > 2500)
  const shape = { id: randomUUID(), version: null, drawing: { ...frame.drawing, kind: 'rectangle', width: 90, height: 90, frameId: a.id } }
  await write({ drawings: [shape] }, 409)
  await write({ drawings: [{ ...shape, drawing: { ...shape.drawing, frameId: id } }] })
  await db.query('DELETE FROM canvas_objects WHERE id = $1', [id])
  assert.ok((await read()).documents.every(d => d.frameId === null))
  await assert.rejects(db.query("UPDATE canvas_objects SET kind = 'frame', frame_id = id WHERE id = $1", [shape.id]), { code: '23514' })
})

test('document update time follows title and text, not canvas moves', options, async t => {
  const { root, send, editor, db } = await fixture(t)
  const doc = await send(editor, 'POST', root + '/documents', {}, 201)
  const time = async () => (await send(editor, 'GET', root)).documents[0].updatedAt
  const before = await time()
  await send(editor, 'PUT', root + '/canvas/positions', [{ id: doc.id, version: doc.version, x: 9, y: 9 }], 204)
  await db.query('UPDATE documents SET revision_due_at = now()')
  assert.equal(await time(), before)
  await db.query("UPDATE documents SET title = 'Renamed'")
  assert.ok(Date.parse(await time()) >= Date.parse(before))
  assert.notEqual(await time(), before)
})

test('layers reorder without moving objects, and documents are placed exactly where asked', options, async t => {
  const { root, send, editor, viewer } = await fixture(t)
  const batch = root + '/canvas/positions'
  const a = await send(editor, 'POST', root + '/documents', { position: { x: -311, y: 77 } }, 201)
  assert.deepEqual([a.x, a.y, a.frameId], [-311, 77, null])
  // Exact placement may overlap. Someone chose that spot.
  const b = await send(editor, 'POST', root + '/documents', { position: { x: -311, y: 77 } }, 201)
  assert.ok(b.zIndex - a.zIndex >= 1024)
  const viewport = { x: 0, y: 0, width: 900, height: 700 }
  for (const body of [{ position: { x: 1.5, y: 0 } }, { position: { x: 0 } }, { position: { x: 0, y: 0 }, viewport }, { position: { x: 1000001, y: 0 } }]) {
    await send(editor, 'POST', root + '/documents', body, 400)
  }
  await send(viewer, 'POST', root + '/documents', { position: { x: 0, y: 0 } }, 403)

  const move = ({ id, version, x, y }, patch) => ({ id, version, x, y, ...patch })
  await send(viewer, 'PUT', batch, [move(b, { zIndex: -5 })], 403)
  await send(editor, 'PUT', batch, [move(b, { zIndex: 1.5 })], 400)
  await send(editor, 'PUT', batch, [move(b, { zIndex: a.zIndex - 1024 })], 204)
  const read = async () => (await send(viewer, 'GET', root)).documents
  let after = (await read()).find(d => d.id === b.id)
  assert.deepEqual([after.zIndex, after.x, after.y], [a.zIndex - 1024, b.x, b.y])
  // A stale order change loses to newer work, and a plain move keeps the layer.
  await send(editor, 'PUT', batch, [move(b, { zIndex: 9 })], 409)
  await send(editor, 'PUT', batch, [move(after, { x: 5 })], 204)
  after = (await read()).find(d => d.id === b.id)
  assert.deepEqual([after.zIndex, after.x], [a.zIndex - 1024, 5])
})

test('the layer migration keeps frames behind drawings and drawings behind documents', options, async t => {
  const { root, send, editor, viewer, db } = await fixture(t)
  const style = { color: 'blue', fill: 'soft', stroke: 'solid', weight: 2, size: 18, bold: false, align: 'left' }
  const doc = await send(editor, 'POST', root + '/documents', {}, 201)
  const other = await send(editor, 'POST', root + '/documents', {}, 201)
  const [frame, low, high] = [randomUUID(), randomUUID(), randomUUID()]
  await send(editor, 'PUT', root + '/canvas/drawings', [[frame, 'frame', 9], [high, 'rectangle', 7], [low, 'ellipse', 3]].map(([id, kind, zIndex]) =>
    ({ id, version: null, drawing: { kind, label: 'x', x: 0, y: 0, width: 400, height: 300, zIndex, style } })), 204)
  await db.query('UPDATE canvas_objects SET z_index = 0 WHERE id = $1', [doc.id])
  await db.query('UPDATE canvas_objects SET z_index = 1 WHERE id = $1', [other.id])
  const before = await send(viewer, 'GET', root)
  await db.query(await readFile(new URL('../migrations/025_canvas_layers.sql', import.meta.url), 'utf8'))
  const after = await send(viewer, 'GET', root)
  const all = [...after.documents, ...after.drawings].sort((x, y) => x.zIndex - y.zIndex)
  assert.deepEqual(all.map(o => o.id), [frame, low, high, doc.id, other.id])
  assert.deepEqual(all.map(o => o.zIndex), [1024, 2048, 3072, 4096, 5120])
  const plain = ({ zIndex, ...rest }) => rest
  assert.deepEqual(after.documents.map(plain), before.documents.map(plain))
})

test('objects move together with free arrow ends or not at all', options, async t => {
  const { root, send, editor, viewer } = await fixture(t)
  const url = root + '/canvas/drawings'
  const doc = await send(editor, 'POST', root + '/documents', {}, 201)
  const id = randomUUID()
  const connection = { first: { x: 0, y: 0 }, second: { x: 90, y: 0 }, direction: 'forward', route: 'straight', label: null,
    style: { color: 'neutral', stroke: 'solid', weight: 2 } }
  await send(editor, 'PUT', url, { drawings: [], connections: [{ id, version: null, connection }] }, 204)
  const read = () => send(viewer, 'GET', root)
  const [line] = (await read()).connections
  const moved = { ...connection, first: { x: 40, y: 0 }, second: { x: 130, y: 0 } }
  const move = { id: doc.id, version: doc.version, x: doc.x + 40, y: doc.y }
  const write = (row, moves, status) => send(editor, 'PUT', url, { drawings: [], connections: row ? [row] : [], moves }, status)
  await write({ id, version: line.version, connection: moved }, [{ ...move, version: randomUUID() }], 409)
  await write({ id, version: randomUUID(), connection: moved }, [move], 409)
  await write(null, [move], 400)
  await write({ id: randomUUID(), version: null, connection: moved }, [move], 400)
  await write({ id, version: line.version, connection: null }, [move], 400)
  await send(viewer, 'PUT', url, { drawings: [], connections: [{ id, version: line.version, connection: moved }], moves: [move] }, 403)
  let state = await read()
  assert.deepEqual([state.documents[0].x, state.connections[0].first.x], [doc.x, 0])
  await write({ id, version: line.version, connection: moved }, [move], 204)
  state = await read()
  assert.deepEqual([state.documents[0].x, state.connections[0].first.x, state.connections[0].second.x], [doc.x + 40, 40, 130])
})

test('overlapping batches never mix, and lost access ends writes and live updates', options, async t => {
  const { app, db, root, send, editor, viewer, project } = await fixture(t)
  const url = root + '/canvas/positions'
  for (let i = 0; i < 6; i++) await send(editor, 'POST', root + '/documents', {}, 201)
  const read = async () => (await send(editor, 'GET', root)).documents
  for (let round = 1; round <= 5; round++) {
    const documents = await read()
    const batch = (rows, x) => app.inject({ method: 'PUT', url, headers: { cookie: editor, origin: 'http://localhost:5173' },
      payload: rows.map(({ id, version, y }) => ({ id, version, x, y })) })
    // Every batch shares documents with another, in a different order.
    const x = round * 1000
    const replies = await Promise.all([batch(documents, x + 1), batch([...documents].reverse(), x + 2), batch(documents.slice(0, 4), x + 3), batch(documents.slice(2).reverse(), x + 4)])
    const codes = replies.map(reply => reply.statusCode)
    assert.equal(codes.filter(code => code === 204).length, 1, codes.join())
    assert.equal(codes.filter(code => code === 409).length, 3, codes.join())
    const winner = codes.indexOf(204) + 1
    const moved = (await read()).filter(item => item.x === x + winner)
    assert.equal(moved.length, winner > 2 ? 4 : 6)
  }

  const origin = await app.listen({ host: '127.0.0.1', port: 0 })
  const stream = await fetch(origin + root + '/events', { headers: { cookie: viewer } })
  const reader = stream.body.getReader()
  assert.match(new TextDecoder().decode((await reader.read()).value), /event: canvas/)
  await db.query("DELETE FROM project_access_grants WHERE project_id = $1 AND role = 'view'", [project.id])
  const [first] = await read()
  await send(editor, 'PUT', url, [{ id: first.id, version: first.version, x: 1, y: 1 }], 204)
  assert.equal((await reader.read()).done, true)
  await send(viewer, 'GET', root, undefined, 404)

  await db.query("UPDATE project_access_grants SET role = 'view' WHERE project_id = $1", [project.id])
  const [next] = await read()
  await send(editor, 'PUT', url, [{ id: next.id, version: next.version, x: 9, y: 9 }], 403)
  await send(editor, 'POST', root + '/documents', {}, 403)
})
