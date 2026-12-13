import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readdir, readFile } from 'node:fs/promises'
import test from 'node:test'
import { Pool } from 'pg'
import * as Y from 'yjs'
import { createApp } from '../dist/app.js'
import { pruneRevisionBatch } from '../dist/revision-retention.js'
import { captureDueRevisions } from '../dist/revision-scheduler.js'
import { initializeWorkspace } from '../dist/initialize-workspace.js'

const connectionString = process.env.TEST_DATABASE_URL
async function fixture(t) {
  const schema = 'trial_' + randomUUID().replaceAll('-', '')
  const admin = new Pool({ connectionString })
  const url = new URL(connectionString)
  url.searchParams.set('options', '-c search_path=' + schema)
  const db = new Pool({ connectionString: url.href })
  const auth = { origin: 'http://localhost:5173', secret: randomUUID() }
  let app
  t.after(async () => {
    await app?.close()
    await db.end()
    await admin.query('DROP SCHEMA IF EXISTS ' + schema + ' CASCADE')
    await admin.end()
  })
  await admin.query('CREATE SCHEMA ' + schema)
  assert.equal((await db.query('SELECT current_schema() AS name')).rows[0].name, schema)
  const migrations = new URL('../migrations/', import.meta.url)
  for (const file of (await readdir(migrations)).filter(f => f.endsWith('.sql')).sort()) {
    await db.query(await readFile(new URL(file, migrations), 'utf8'))
  }
  const credentials = { email: 'editor@example.com', password: randomUUID() }
  await initializeWorkspace(db, { workspaceName: 'Trial', adminName: 'Editor', ...credentials })
  app = createApp(url.href, auth)
  async function send(cookie, method, url, payload, status = 200) {
    const response = await app.inject({ method, url, headers: { cookie, origin: auth.origin }, payload })
    assert.equal(response.statusCode, status, response.body)
    return response.body ? response.json() : null
  }
  async function login(payload) {
    const response = await app.inject({ method: 'POST', url: '/auth/sign-in/email', payload })
    assert.equal(response.statusCode, 200)
    return response.cookies.map(c => c.name + '=' + c.value).join('; ')
  }
  const editor = await login(credentials)
  const project = await send(editor, 'POST', '/projects', { name: 'Project' }, 201)
  const root = '/projects/' + project.id
  const invite = await send(editor, 'POST', root + '/invites', { role: 'view' }, 201)
  const token = new URLSearchParams(new URL(invite.url).hash.slice(1)).get('token')
  const user = { email: 'viewer@example.com', password: randomUUID() }
  await send('', 'POST', '/invites/register', { token, name: 'Viewer', ...user }, 201)
  const viewer = await login(user)
  async function restart() {
    await app.close()
    app = createApp(url.href, auth)
    await app.ready()
  }
  return { db, editor, viewer, project, root, send, login, restart, credentials }
}

test('manual and automatic checkpoints preserve state, attribution and permissions', { skip: !connectionString }, async t => {
  const { db, editor, viewer, root, send, login, restart, credentials } = await fixture(t)
  const doc = await send(editor, 'POST', root + '/documents', {}, 201)
  const path = root + '/documents/' + doc.id
  const revisions = path + '/revisions'
  const save = name => send(editor, 'POST', revisions, { name }, 201)
  await send('', 'GET', revisions, undefined, 401)
  await send(viewer, 'POST', revisions, { name: 'Denied' }, 403)
  await send(editor, 'POST', revisions, { name: '  ' }, 400)
  await send(editor, 'POST', revisions, { name: 'Invalid', snapshot: 'bad' }, 400)
  assert.deepEqual((await send(viewer, 'GET', revisions)).revisions, [])
  const content = { type: 'doc', content: [{ type: 'paragraph', content: [
    { type: 'text', marks: [{ type: 'bold' }], text: 'Request' }
  ] }] }
  await send(editor, 'PUT', path + '/content', { content, version: 0 })
  const pending = async () => (await db.query(
    'SELECT revision_due_at AS due, pending_contributors AS people FROM documents WHERE id = $1', [doc.id],
  )).rows[0]
  const { rows: [creator] } = await db.query('SELECT id FROM "user" WHERE email = $1', [credentials.email])
  assert.deepEqual((await pending()).people, [creator.id])
  const initial = await save(' Initial ')
  assert.equal(initial.revisionNumber, '2')
  assert.deepEqual(initial.contributorIds, [creator.id])
  assert.deepEqual(await pending(), { due: null, people: [] })
  assert.equal(initial.name, 'Initial')
  assert.equal(initial.liveVersion, '1')
  await send(editor, 'PATCH', path, { title: 'New title' })
  const firstDeadline = (await pending()).due
  const { rows: [clock] } = await db.query('SELECT clock_timestamp() AS time')
  assert(Math.abs(firstDeadline - clock.time - 600_000) < 5000)
  const sync = path + '/collaboration'
  const live = new Y.Doc()
  live.getXmlFragment('body')
  Y.applyUpdate(live, Buffer.from((await send(editor, 'GET', sync)).state, 'base64'))
  const diagram = randomUUID()
  live.getMap('diagrams').set(diagram, { title: 'Flow', source: 'graph LR; A-->B' })
  const text = live.getXmlFragment('body').get(0).get(0)
  const anchor = i => Buffer.from(Y.encodeRelativePosition(Y.createRelativePositionFromTypeIndex(text, i))).toString('base64')
  const link = randomUUID()
  live.getMap('diagramLinks').set(link, { diagramId: diagram, from: anchor(0), to: anchor(7) })
  const update = Buffer.from(Y.encodeStateAsUpdate(live)).toString('base64')
  await send(editor, 'POST', sync, { update }, 204)
  await send(editor, 'POST', sync, { update }, 204)
  assert.deepEqual(await pending(), { due: firstDeadline, people: [creator.id] })
  assert.equal(await captureDueRevisions(db), 0)
  const [a, b] = await Promise.all([save('First'), save('Second')])
  assert.equal(a.liveVersion, '3')
  assert.equal(b.liveVersion, '3')
  assert.deepEqual([a.revisionNumber, b.revisionNumber].sort(), ['3', '4'])
  await send(editor, 'POST', sync, { update }, 204)
  await send(editor, 'PATCH', path, { title: 'New title' })
  assert.deepEqual(await pending(), { due: null, people: [] })
  text.insert(7, ' changed')
  await send(editor, 'POST', sync, { update: Buffer.from(Y.encodeStateAsUpdate(live)).toString('base64') }, 204)
  const secondInvite = await send(editor, 'POST', root + '/invites', { role: 'edit' }, 201)
  const secondToken = new URLSearchParams(new URL(secondInvite.url).hash.slice(1)).get('token')
  const otherUser = { email: 'second@example.com', password: randomUUID() }
  await send('', 'POST', '/invites/register', { token: secondToken, name: 'Second', ...otherUser }, 201)
  const second = await login(otherUser)
  const { rows: [secondUser] } = await db.query('SELECT id FROM "user" WHERE email = $1', [otherUser.email])
  const deadline = (await pending()).due
  await send(second, 'PATCH', path, { title: 'Later title' })
  assert.deepEqual(await pending(), { due: deadline, people: [creator.id, secondUser.id] })
  // Simulate a missed deadline and check that startup catches up.
  const expire = () => db.query("UPDATE documents SET revision_due_at = now() - interval '1 second' WHERE id = $1", [doc.id])
  await expire()
  await restart()
  const timeline = (await send(viewer, 'GET', revisions)).revisions
  assert.equal(timeline.length, 5)
  const latest = timeline[0]
  assert.equal(latest.source, 'automatic')
  assert.equal(latest.createdBy, null)
  assert.deepEqual(latest.contributorIds, [creator.id, secondUser.id])
  assert.deepEqual(latest.contributorNames, ['Editor', 'Second'])
  assert.equal(latest.title, 'Later title')
  const auto = await send(viewer, 'GET', revisions + '/' + latest.id)
  const restored = new Y.Doc()
  restored.getXmlFragment('body')
  Y.applyUpdate(restored, Buffer.from(auto.snapshot, 'base64'))
  assert.match(restored.getXmlFragment('body').toString(), /changed/)
  assert.deepEqual(await pending(), { due: null, people: [] })
  assert.equal(await captureDueRevisions(db), 0)
  await send(second, 'PATCH', path, { title: 'Next window' })
  await expire()
  const counts = await Promise.all([captureDueRevisions(db), captureDueRevisions(db)])
  assert.equal(counts[0] + counts[1], 1)
  assert.deepEqual((await send(editor, 'GET', revisions)).revisions[0].contributorIds, [secondUser.id])
  const list = await send(viewer, 'GET', revisions + '?before=3')
  assert.deepEqual(list.revisions.map(r => r.revisionNumber), ['2','1'])
  assert.equal(list.revisions[0].authorName, 'Editor')
  assert(!('snapshot' in list.revisions[0]))
  const preview = await send(viewer, 'GET', revisions + '/' + a.id)
  assert.equal(preview.title, 'New title')
  const history = new Y.Doc()
  history.getXmlFragment('body')
  Y.applyUpdate(history, Buffer.from(preview.snapshot, 'base64'))
  assert.equal(history.getMap('diagrams').get(diagram).title, 'Flow')
  const historicalText = history.getXmlFragment('body').get(0).get(0)
  assert.equal(historicalText.toDelta()[0].insert, 'Request')
  assert.ok(historicalText.toDelta()[0].attributes.bold)
  const to = history.getMap('diagramLinks').get(link).to
  const end = Y.createAbsolutePositionFromRelativePosition(Y.decodeRelativePosition(Buffer.from(to, 'base64')), history)
  assert.equal(end.type, historicalText)
  assert.equal(end.index, 7)
  const first = await send(viewer, 'GET', revisions + '/' + initial.id)
  const seeded = new Y.Doc()
  seeded.getXmlFragment('body')
  Y.applyUpdate(seeded, Buffer.from(first.snapshot, 'base64'))
  assert.equal(seeded.getXmlFragment('body').get(0).get(0).toDelta()[0].insert, 'Request')
  assert.equal(seeded.getMap('diagrams').size, 0)
  const current = await send(viewer, 'GET', path + '/content')
  assert.match(JSON.stringify(current.content), /changed/)
  const other = await send(editor, 'POST', root + '/documents', {}, 201)
  await send(viewer, 'GET', revisions.replace(doc.id, other.id) + '/' + a.id, undefined, 404)
  await db.query("DELETE FROM project_access_grants WHERE role = 'view'")
  await send(viewer, 'GET', revisions, undefined, 404)
  await send(viewer, 'GET', revisions + '/' + a.id, undefined, 404)
})

test('daily retention protects recent, named and per-document latest revisions', { skip: !connectionString }, async t => {
  const { db, editor, viewer, root, project, send, restart } = await fixture(t)
  const path = '/workspace/revision-retention'
  const defaults = { days: 90, keepLatest: 50 }
  assert.deepEqual(await send(editor, 'GET', path), defaults)
  await send('', 'GET', path, undefined, 401)
  for (const method of ['GET', 'POST', 'PUT']) {
    await send(viewer, method, path, method === 'GET' ? undefined : defaults, 403)
  }
  await send(editor, 'PUT', path, { days: 0, keepLatest: 1 }, 400)
  await send(editor, 'PUT', path, { days: 1, keepLatest: 1.5 }, 400)

  const busy = await send(editor, 'POST', root + '/documents', {}, 201)
  const quiet = await send(editor, 'POST', root + '/documents', {}, 201)
  for (const [id, count] of [[busy.id, 310], [quiet.id, 50]]) {
    // Gaps and out-of-order dates catch policies based on max(number) or age alone.
    await db.query(
      `INSERT INTO document_revisions
         (id, document_id, revision_number, live_version, title, snapshot, source, name, created_at)
       SELECT gen_random_uuid(), $1, n * 2, n, 'Test', 'bytes',
              CASE WHEN n = 1 THEN 'manual' ELSE 'automatic' END,
              CASE WHEN n = 1 THEN 'Release' END,
              now() - CASE WHEN n = 2 THEN interval '89 days' ELSE interval '91 days' END
       FROM generate_series(1, $2::int) n`, [id, count],
    )
    await db.query('UPDATE documents SET revision_number = $2 WHERE id = $1', [id, count * 2])
  }
  await db.query("INSERT INTO project_images VALUES (gen_random_uuid(), $1, 'image/png', 'image', now())", [project.id])
  const live = () => db.query('SELECT * FROM documents ORDER BY id').then(result => result.rows)
  const before = await live()
  const remaining = async id => (await db.query(
    'SELECT revision_number::int AS n FROM document_revisions WHERE document_id = $1 ORDER BY revision_number', [id],
  )).rows.map(row => row.n)
  const preview = await send(editor, 'POST', path, defaults)
  assert.equal(preview.count, '258')
  assert(Number(preview.snapshotBytes) > 0)
  assert.equal((await remaining(busy.id)).length, 310)
  assert.equal(await pruneRevisionBatch(db), null)

  const nextDay = () => db.query("UPDATE workspaces SET revision_cleanup_day = current_date - 2")
  await nextDay()
  assert.equal(await pruneRevisionBatch(db), 250)
  // Simulate stopping between batches. The startup scan completes the same run.
  await restart()
  assert.equal(await pruneRevisionBatch(db), null)
  assert.deepEqual(await remaining(busy.id), [2, 4, ...Array.from({ length: 50 }, (_, i) => 522 + i * 2)])
  assert.equal((await remaining(quiet.id)).length, 50)
  assert.deepEqual(await live(), before)
  assert.equal((await db.query('SELECT * FROM project_images')).rowCount, 1)

  const shorter = { days: 30, keepLatest: 10 }
  assert.deepEqual(await send(editor, 'PUT', path, shorter), shorter)
  assert.equal(await pruneRevisionBatch(db), null)
  await nextDay()
  const results = await Promise.all([pruneRevisionBatch(db), pruneRevisionBatch(db)])
  assert(results.includes(null))
  assert(results.includes(80))
  assert.deepEqual(await remaining(quiet.id), [2, 82, 84, 86, 88, 90, 92, 94, 96, 98, 100])
  assert.equal((await remaining(busy.id)).length, 11)
})
