import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import test from 'node:test'
import { purgeTrash } from '../dist/document-trash.js'
import { fixture } from './fixture.mjs'

const options = { skip: !process.env.TEST_DATABASE_URL }
const style = { color: 'blue', fill: 'soft', stroke: 'solid', weight: 2, size: 18, bold: false, align: 'center' }
const line = (first, second, label = null) => ({ id: randomUUID(), version: null, connection: { first, second, label, direction: 'forward', route: 'straight', style: { color: 'red', stroke: 'dashed', weight: 2 } } })

async function trashFixture(t) {
  const f = await fixture(t)
  const { send, editor, root } = f
  return { ...f,
    read: () => send(editor, 'GET', root),
    create: (x, y = 0) => send(editor, 'POST', root + '/documents', { position: { x, y } }, 201),
    draw: (drawings, connections = [], status = 204) => send(editor, 'PUT', root + '/canvas/drawings', { drawings, connections }, status),
    trash: (documents, status = 204, cookie = editor) => send(cookie, 'POST', root + '/trash', { documents }, status),
    restore: (documents, status = 204, cookie = editor) => send(cookie, 'POST', root + '/trash/restore', { documents }, status),
    listed: async () => (await send(editor, 'GET', root + '/trash')).documents.map(item => item.id),
  }
}

test('trash hides a document everywhere and restore brings back the same one', options, async t => {
  const f = await trashFixture(t)
  const { db, send, editor, viewer, root, project, restart } = f
  const [doc, other] = [await f.create(0), await f.create(500)]
  const url = root + '/documents/' + doc.id
  await send(editor, 'PUT', url + '/content', { version: (await send(editor, 'GET', url + '/content')).version, content: { type: 'doc', content: [
    { type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'Zebra' }] }, { type: 'paragraph', content: [{ type: 'text', text: 'Stripes' }] }] } })
  await send(editor, 'POST', url + '/revisions', { name: 'First' }, 201)
  const frame = randomUUID(), box = randomUUID(), arrow = line({ id: doc.id }, { id: other.id }, 'calls'), loose = line({ id: box }, { id: doc.id })
  await f.draw([{ id: frame, version: null, drawing: { kind: 'frame', label: 'Backend', x: 0, y: 0, width: 600, height: 500, zIndex: 1, style } },
    { id: box, version: null, drawing: { kind: 'rectangle', label: 'Redis', x: 0, y: 180, width: 184, height: 112, zIndex: 9000, style } }], [arrow, loose])
  const placed = (await f.read()).documents.find(d => d.id === doc.id)
  await send(editor, 'PUT', root + '/canvas/positions', [{ id: doc.id, version: placed.version, x: 10, y: 20, width: 300, height: 120, frameId: frame, zIndex: 5000 }], 204)
  await send(editor, 'PATCH', root + '/ai-policy', { policy: 'direct' }, 204)
  const token = 'Bearer ' + (await send(editor, 'POST', '/personal-access-tokens', { name: 'AI', projects: [{ projectId: project.id, scope: 'write' }] }, 201)).secret
  const outline = await send('', 'GET', url + '/outline', undefined, 200, token)
  const section = url + '/sections/' + outline.outline[0].id
  const revisions = await send(viewer, 'GET', url + '/revisions')
  const before = await f.read()

  await f.trash([doc.id], 403, viewer)
  await send(viewer, 'GET', root + '/trash', undefined, 403)
  await f.trash([doc.id, randomUUID()], 409)
  await f.trash([doc.id, doc.id], 400)
  await send('', 'POST', root + '/trash', { documents: [doc.id] }, 403, token)
  assert.deepEqual(await f.read(), before)
  await f.trash([doc.id])
  await f.trash([doc.id], 409)
  await restart()

  const hidden = await f.read()
  assert.deepEqual([hidden.documents.map(d => d.id), hidden.connections], [[other.id], []])
  for (const [method, path, body] of [['GET', '/content'], ['GET', '/collaboration'], ['GET', '/revisions'], ['GET', '/outline'], ['GET', '/related'], ['GET', '/collaboration/events'],
    ['PATCH', '', { title: 'New' }], ['PUT', '/content', { version: 2, content: { type: 'doc', content: [{ type: 'paragraph' }] } }], ['POST', '/revisions', { name: 'Late' }]]) {
    await send(editor, method, url + path, body, 404)
  }
  for (const path of [url + '/outline', section]) await send('', 'GET', path, undefined, 404, token)
  await send('', 'PUT', section, { expectedLiveVersion: outline.liveVersion, body: [] }, 404, token)
  assert.equal((await send('', 'GET', root, undefined, 200, token)).documents.length, 1)
  assert.deepEqual((await send(viewer, 'POST', root + '/search', { query: 'zebra' })).results, [])
  assert.deepEqual((await send(viewer, 'GET', root + '/documents/' + other.id + '/related')).documents, [])
  assert.equal((await send(editor, 'GET', '/projects')).projects[0].preview.cards.length, 1)
  assert.equal((await send(editor, 'GET', root + '/ai-policy')).documents.length, 1)

  const { documents: [item], canDelete } = await send(editor, 'GET', root + '/trash')
  assert.deepEqual([item.id, item.trashedBy, canDelete], [doc.id, 'Editor', true])
  assert.equal(Date.parse(item.expiresAt) - Date.parse(item.trashedAt), 30 * 86_400_000)

  await f.restore([doc.id], 403, viewer)
  await f.restore([doc.id])
  await f.restore([doc.id], 409)
  const after = await f.read()
  const stable = state => ({ ...state, documents: state.documents.map(({ version: _, ...rest }) => rest) })
  assert.deepEqual(stable(after), stable(before))
  assert.deepEqual(await send(viewer, 'GET', url + '/revisions'), revisions)
  assert.equal((await send(viewer, 'POST', root + '/search', { query: 'zebra' })).results.length, 1)
  // Positions from before the trip through Trash are stale.
  await send(editor, 'PUT', root + '/canvas/positions', [{ id: doc.id, version: before.documents[0].version, x: 0, y: 0 }], 409)
  assert.equal((await db.query('SELECT count(*) FROM document_records WHERE trash IS NOT NULL')).rows[0].count, '0')
})

test('connections return in any restore order, and only where both ends survive', options, async t => {
  const f = await trashFixture(t)
  const [a, b, c] = [await f.create(0), await f.create(400), await f.create(800)]
  const box = randomUUID(), ab = line({ id: a.id }, { id: b.id }), bc = line({ id: b.id }, { id: c.id }, 'old'), boxed = line({ id: box }, { id: a.id }), free = line({ id: a.id }, { x: 5, y: 400 })
  await f.draw([{ id: box, version: null, drawing: { kind: 'rectangle', label: '', x: 0, y: 200, width: 100, height: 100, zIndex: 1, style } }], [ab, bc, boxed, free])
  const ids = async () => (await f.read()).connections.map(item => item.id).sort()
  const all = await ids()

  for (const [out, back] of [[[[a.id, b.id]], [[a.id], [b.id]]], [[[a.id], [b.id]], [[a.id], [b.id]]], [[[b.id], [a.id]], [[b.id], [a.id]]], [[[a.id, b.id, c.id]], [[c.id], [a.id], [b.id]]], [[[a.id, b.id]], [[b.id, a.id]]]]) {
    for (const group of out) await f.trash(group)
    for (const group of back) await f.restore(group)
    assert.deepEqual(await ids(), all, JSON.stringify([out.length, back.length]))
  }

  await f.trash([a.id])
  const state = await f.read()
  await f.draw([{ id: box, version: state.drawings[0].version, drawing: null }])
  await f.trash([c.id])
  await f.restore([a.id])
  assert.deepEqual(await ids(), [ab.id, free.id].sort())
  await f.restore([c.id])
  await f.trash([b.id])
  await f.restore([b.id])
  assert.deepEqual(await ids(), [ab.id, bc.id, free.id].sort())
})

test('simultaneous deletes, edits and moves stay consistent', options, async t => {
  const f = await trashFixture(t)
  const { send, editor, root } = f
  for (let round = 0; round < 12; round++) {
    const doc = await f.create(round * 400), url = root + '/documents/' + doc.id
    const live = await send(editor, 'GET', url + '/collaboration')
    const replies = await Promise.all([
      f.trash([doc.id], [204, 409]), f.trash([doc.id], [204, 409]),
      send(editor, 'PATCH', url, { title: 'Renamed', generation: live.generation }, [200, 404]),
      send(editor, 'PUT', root + '/canvas/positions', [{ id: doc.id, version: doc.version, x: 7, y: 7 }], [204, 404, 409]),
    ])
    assert.equal(replies.length, 4)
    assert.deepEqual(await f.listed(), [doc.id])
    assert.equal((await f.read()).documents.length, round)
    await f.restore([doc.id])
  }
})

test('an open stream ends when its document moves to Trash', options, async t => {
  const f = await trashFixture(t)
  const doc = await f.create(0)
  const origin = await f.app.listen({ host: '127.0.0.1', port: 0 })
  const stream = await fetch(origin + f.root + '/documents/' + doc.id + '/collaboration/events', { headers: { cookie: f.viewer } })
  const reader = stream.body.getReader()
  await reader.read()
  await f.trash([doc.id])
  assert.equal((await reader.read()).done, true)
})

test('Git keeps its documents until the file is missing', options, async t => {
  const f = await trashFixture(t)
  const { send, editor, root, project, db } = f
  const token = 'Bearer ' + (await send(editor, 'POST', '/personal-access-tokens', { name: 'Sync', projects: [{ projectId: project.id, scope: 'none', publish: true }] }, 201)).secret
  const url = root + '/repositories/' + randomUUID() + '/sources'
  const put = (patch, status = 200) => send('', 'PUT', url, { path: 'one.md', markdown: '# One', workingTree: false, state: 'synced', expected: null, ...patch }, status, token)
  const sources = async () => (await send('', 'GET', url, undefined, 200, token)).sources
  const expected = async () => { const [s] = await sources(); return { path: s.path, publishedHash: s.publishedHash, gitHash: s.gitHash ?? '', state: s.state } }
  const { documentId } = await put({})
  const plain = await f.create(600)
  await f.trash([plain.id, documentId], 403)
  await put({ expected: await expected(), state: 'paused', markdown: undefined })
  await f.trash([documentId], 403)
  assert.equal((await f.read()).documents.length, 2)

  await put({ expected: await expected(), state: 'missing', markdown: undefined })
  const missing = await sources()
  await f.trash([documentId])
  assert.deepEqual(await sources(), [])
  await f.restore([documentId])
  assert.deepEqual(await sources(), missing)

  // Git publishes the path again while the old document is in Trash.
  await f.trash([documentId])
  const next = await put({})
  assert.notEqual(next.documentId, documentId)
  await f.restore([documentId])
  const documents = (await f.read()).documents
  assert.equal(documents.find(d => d.id === next.documentId).repository.path, 'one.md')
  assert.equal(documents.find(d => d.id === documentId).repository, null)
  assert.equal((await db.query('SELECT count(*) FROM repository_sources')).rows[0].count, '1')
})

test('permanent deletion needs an admin or 30 days', options, async t => {
  const f = await trashFixture(t)
  const { db, send, editor, viewer, root, project } = f
  const [a, b, c] = [await f.create(0), await f.create(400), await f.create(800)]
  const remove = (id, status, cookie = editor) => send(cookie, 'DELETE', root + '/trash/' + id, undefined, status)
  await send(editor, 'POST', root + '/documents/' + a.id + '/revisions', { name: 'Kept' }, 201)
  await remove(a.id, 409)
  await f.trash([a.id, b.id, c.id])
  await db.query("UPDATE project_access_grants SET role = 'edit' WHERE project_id = $1", [project.id])
  assert.equal((await send(viewer, 'GET', root + '/trash')).canDelete, false)
  await remove(a.id, 403, viewer)
  await remove(a.id, 204)
  await remove(a.id, 409)
  assert.equal((await db.query('SELECT count(*) FROM document_revisions WHERE document_id = $1', [a.id])).rows[0].count, '0')

  await db.query("UPDATE document_records SET trashed_at = now() - interval '29 days 23 hours' WHERE id = $1", [b.id])
  await db.query("UPDATE document_records SET trashed_at = now() - interval '30 days 1 minute' WHERE id = $1", [c.id])
  assert.equal(await purgeTrash(db), 1)
  assert.deepEqual(await f.listed(), [b.id])
  await f.restore([b.id], 204, viewer)
  assert.equal(await purgeTrash(db), 0)
})
