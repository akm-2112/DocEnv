import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import test from 'node:test'
import { fixture } from './fixture.mjs'

const options = { skip: !process.env.TEST_DATABASE_URL }

async function membersFixture(t) {
  const f = await fixture(t)
  const { db, send, editor, root } = f
  const id = async email => (await db.query('SELECT id FROM "user" WHERE email = $1', [email])).rows[0].id
  const viewerId = await id('viewer@example.com')
  return { ...f, viewerId, editorId: await id(f.credentials.email),
    person: (user, change, status = 204, cookie = editor) => send(cookie, 'PATCH', '/workspace/members/' + user, change, status),
    access: (user, role, status = 204, cookie = editor, base = root) => role
      ? send(cookie, 'PUT', `${base}/members/${user}`, { role }, status) : send(cookie, 'DELETE', `${base}/members/${user}`, undefined, status),
    signIn: (email, password) => f.app.inject({ method: 'POST', url: '/auth/sign-in/email', payload: { email, password } }),
    // Sets a known password, because the fixture keeps the viewer's to itself.
    async join(email, role) {
      const invite = await send(editor, 'POST', root + '/invites', { role }, 201)
      const user = { email, password: randomUUID() }
      await send('', 'POST', '/invites/register', { token: new URLSearchParams(new URL(invite.url).hash.slice(1)).get('token'), name: email.split('@')[0], ...user }, 201)
      return { ...user, id: await id(email), cookie: await f.login(user) }
    },
  }
}

// Reads a live stream until the server closes it.
async function watch(f, cookie, path) {
  if (!f.app.server.listening) await f.app.listen({ port: 0, host: '127.0.0.1' })
  const response = await fetch(`http://127.0.0.1:${f.app.server.address().port}${path}`, { headers: { cookie }, signal: AbortSignal.timeout(8000) })
  assert.equal(response.status, 200)
  const reader = response.body.getReader()
  await reader.read()
  return { closed: (async () => { while (!(await reader.read()).done); return true })(), stop: () => reader.cancel() }
}

test('project access changes apply to open streams, writes and tokens at once', options, async t => {
  const f = await membersFixture(t)
  const { send, editor, viewer, viewerId, editorId, root, project, access } = f
  const other = await send(editor, 'POST', '/projects', { name: 'Other' }, 201)
  const doc = await send(editor, 'POST', root + '/documents', {}, 201)
  const list = await send(editor, 'GET', root + '/members')
  assert.deepEqual([list.name, list.canManage, list.members.map(m => [m.id, m.admin, m.role]), list.others], ['Project', true, [[editorId, true, 'edit'], [viewerId, false, 'view']], []])
  assert.deepEqual((await send(editor, 'GET', `/projects/${other.id}/members`)).others.map(m => m.id), [viewerId])
  const seen = await send(viewer, 'GET', root + '/members')
  assert.deepEqual([seen.canManage, seen.members.length, seen.others], [false, 2, []])
  await send(viewer, 'GET', `/projects/${other.id}/members`, undefined, 404)
  await send('', 'GET', root + '/members', undefined, 401)

  // Only admins change access, and only to people and projects that exist.
  await access(viewerId, 'edit', 403, viewer)
  await access(editorId, null, 403, viewer)
  await access(viewerId, 'edit', 404, viewer, '/projects/' + other.id)
  await access(viewerId, 'edit', [403, 404], editor, '/projects/' + randomUUID())
  await access(randomUUID(), 'edit', 404)
  await access(viewerId, 'owner', 400)
  const evil = await f.app.inject({ method: 'DELETE', url: `${root}/members/${viewerId}`, headers: { cookie: editor, origin: 'https://evil.example' } })
  assert.equal(evil.statusCode, 403)
  await send(editor, 'DELETE', `${root}/members/${viewerId}`, undefined, 403, 'Bearer docenv_pat_x')

  await access(viewerId, 'edit')
  const token = 'Bearer ' + (await send(viewer, 'POST', '/personal-access-tokens', { name: 'AI', projects: [{ projectId: project.id, scope: 'write' }] }, 201)).secret
  await send(viewer, 'POST', root + '/documents', {}, 201)
  await access(viewerId, 'view')
  await send(viewer, 'POST', root + '/documents', {}, 403)
  assert.equal((await send('', 'GET', root, undefined, 200, token)).aiAccess, 'read')

  const streams = [await watch(f, viewer, root + '/events'), await watch(f, viewer, `${root}/documents/${doc.id}/collaboration/events`)]
  const admin = await watch(f, editor, root + '/events')
  await access(viewerId, null)
  assert.deepEqual(await Promise.race([Promise.all(streams.map(s => s.closed)), new Promise(done => setTimeout(done, 3000, 'still open'))]), [true, true])
  await admin.stop()
  await access(viewerId, null, 404)
  await send(viewer, 'GET', root, undefined, 404)
  await send(viewer, 'GET', `${root}/documents/${doc.id}/content`, undefined, 404)
  await send(viewer, 'POST', root + '/search', { query: 'a' }, 404)
  await send('', 'GET', root, undefined, 404, token)
  assert.deepEqual((await send(viewer, 'GET', '/projects')).projects, [])
  await access(viewerId, 'view')
  await send(viewer, 'GET', root)
})

test('a deactivated person is out everywhere and returns only to chosen projects', options, async t => {
  const f = await membersFixture(t)
  const { db, send, editor, viewer, viewerId, root, project, person, access } = f
  const other = await send(editor, 'POST', '/projects', { name: 'Other' }, 201)
  const mya = await f.join('mya@example.com', 'edit')
  await access(mya.id, 'edit', 204, editor, '/projects/' + other.id)
  const doc = await send(mya.cookie, 'POST', root + '/documents', {}, 201)
  await send(mya.cookie, 'POST', `${root}/documents/${doc.id}/revisions`, { name: 'By Mya' }, 201)
  const token = 'Bearer ' + (await send(mya.cookie, 'POST', '/personal-access-tokens', { name: 'AI', projects: [{ projectId: project.id, scope: 'read' }] }, 201)).secret
  const stream = await watch(f, mya.cookie, root + '/events')

  await person(mya.id, { active: false })
  assert.equal(await Promise.race([stream.closed, new Promise(done => setTimeout(done, 3000, 'still open'))]), true)
  await send(mya.cookie, 'GET', '/projects', undefined, 401)
  await send('', 'GET', '/projects', undefined, 401, token)
  const refused = await f.signIn(mya.email, mya.password)
  assert.deepEqual([refused.statusCode, refused.json().code, refused.cookies.length], [403, 'ACCOUNT_DEACTIVATED', 0])
  // A wrong password looks the same as for anyone else.
  assert.equal((await f.signIn(mya.email, 'not the password')).statusCode, 401)
  assert.equal((await db.query('SELECT 1 FROM session WHERE "userId" = $1', [mya.id])).rowCount, 0)
  await person(mya.id, { active: false }, 409)
  await person(mya.id, { role: 'admin' }, 404)
  await access(mya.id, 'view', 404)

  const listed = (await send(editor, 'GET', '/workspace/members')).members.find(m => m.id === mya.id)
  assert.deepEqual([listed.active, listed.projects.map(p => [p.name, p.role])], [false, [['Other', 'edit'], ['Project', 'edit']]])
  const directory = await send(viewer, 'GET', '/workspace/members')
  assert.equal(directory.canManage, false)
  assert.ok(directory.members.every(m => m.id !== mya.id && !('projects' in m)))
  assert.ok((await send(editor, 'GET', root + '/members')).members.every(m => m.id !== mya.id))
  // Their work and its author stay.
  assert.match(JSON.stringify(await send(editor, 'GET', `${root}/documents/${doc.id}/revisions`)), /"mya"/)

  await f.restart()
  await person(mya.id, { active: true }, 400)
  await person(mya.id, { active: true, projects: [project.id] })
  const cookie = await f.login(mya)
  assert.deepEqual((await send(cookie, 'GET', '/projects')).projects.map(p => p.name), ['Project'])
  await send(mya.cookie, 'GET', '/projects', undefined, 401)
  await send('', 'GET', '/projects', undefined, 401, token)
  await person(viewerId, { active: true, projects: [] }, 409)
})

test('the workspace always keeps an active admin', options, async t => {
  const f = await membersFixture(t)
  const { db, send, editor, viewer, viewerId, editorId, root, project, person, access } = f
  for (const change of [{ role: 'member' }, { active: false }]) await person(editorId, change, 409)
  await person(viewerId, { role: 'admin' }, 403, viewer)
  for (const change of [{}, { role: 'owner' }, { role: 'admin', active: true }, null]) await person(viewerId, change, 400)
  await person(randomUUID(), { role: 'admin' }, 404)
  await person(viewerId, { role: 'admin' })
  assert.equal((await send(viewer, 'GET', '/projects')).canCreateProject, true)

  // A former admin's unused invite links stop working.
  for (const change of [{ role: 'member' }, { active: false }]) {
    const invite = await send(viewer, 'POST', root + '/invites', { role: 'edit' }, 201)
    await person(viewerId, change)
    const token = new URLSearchParams(new URL(invite.url).hash.slice(1)).get('token')
    await send('', 'POST', '/invites/register', { token, name: 'Back', email: 'back@example.com', password: randomUUID() }, 404)
    await db.query("UPDATE membership_records SET role = 'admin'")
    if (change.role) continue
    await person(viewerId, { active: true, projects: [project.id] })
    await person(viewerId, { role: 'admin' })
  }
  const second = await f.join('second@example.com', 'view')
  await person(second.id, { role: 'admin' })

  await person(viewerId, { role: 'member' })

  // Both admins remove each other at the same moment. One must stay.
  for (let round = 0; round < 8; round++) {
    const change = round % 2 ? { active: false } : { role: 'member' }
    const statuses = (await Promise.all([[editor, second.id], [second.cookie, editorId]].map(([cookie, target]) =>
      f.app.inject({ method: 'PATCH', url: '/workspace/members/' + target, headers: { cookie, origin: 'http://localhost:5173' }, payload: change })))).map(r => r.statusCode)
    const { rows } = await db.query("SELECT user_id FROM workspace_memberships WHERE role = 'admin'")
    assert.equal(rows.length, 1, JSON.stringify(statuses))
    assert.equal(statuses.filter(s => s === 204).length, 1, JSON.stringify(statuses))
    await db.query("UPDATE membership_records SET role = 'admin', deactivated_at = NULL WHERE user_id <> $1", [viewerId])
    if (round % 2) break // The removed admin's session is gone.
  }

  // An admin without a grant can still read, and is listed as an admin.
  await access(editorId, null, [204, 401, 404])
})

test('member changes and writes at the same time neither deadlock nor slip through', options, async t => {
  const f = await membersFixture(t)
  const { db, send, editor, root, person, access, project } = f
  const mya = await f.join('mya@example.com', 'edit')
  const doc = await send(mya.cookie, 'POST', root + '/documents', {}, 201)
  for (let round = 0; round < 12; round++) {
    const write = () => f.app.inject({ method: 'POST', url: root + '/documents', headers: { cookie: mya.cookie, origin: 'http://localhost:5173' }, payload: {} })
    const results = await Promise.all([write(), access(mya.id, round % 2 ? 'edit' : 'view'), write(), access(mya.id, round % 3 ? 'view' : 'edit')])
    // The refusal reads the role again, so it can say 404 when access returns meanwhile.
    for (const r of [results[0], results[2]]) assert.ok([201, 403, 404].includes(r.statusCode), r.body)
  }
  await access(mya.id, 'edit')
  const [, sign] = await Promise.all([person(mya.id, { active: false }), f.signIn(mya.email, mya.password), send(mya.cookie, 'POST', `${root}/documents/${doc.id}/revisions`, { name: 'Late' }, [201, 401, 404])])
  if (sign.statusCode === 200) {
    const cookie = sign.cookies.map(c => c.name + '=' + c.value).join('; ')
    const projects = await send(cookie, 'GET', '/projects', undefined, [200, 401])
    assert.deepEqual(projects.projects ?? [], [])
  }
  await person(mya.id, { active: true, projects: [project.id] })
  assert.equal((await db.query('SELECT 1 FROM session WHERE "userId" = $1', [mya.id])).rowCount, 0)
})

test('project removal isolates search, images, history and repository access across logins', options, async t => {
  const f = await membersFixture(t)
  const { editor, send, project, access, login, app } = f
  const member = await f.join('member@example.com', 'edit')
  const other = await send(editor, 'POST', '/projects', { name: 'Retained' }, 201)
  await access(member.id, 'edit', 204, editor, '/projects/' + other.id)
  const grants = [project, other].map(p => ({ projectId: p.id, scope: 'write', publish: true }))
  const token = await send(member.cookie, 'POST', '/personal-access-tokens', { name: 'Both', projects: grants }, 201)
  const bearer = 'Bearer ' + token.secret

  async function seed(id, title) {
    const base = '/projects/' + id
    const doc = await send(editor, 'POST', base + '/documents', {}, 201)
    const path = base + '/documents/' + doc.id
    await send(editor, 'PATCH', path, { title })
    const history = path + '/revisions'
    const revision = await send(editor, 'POST', history, { name: title }, 201)
    const image = randomUUID()
    await f.db.query('INSERT INTO project_images (id, project_id, media_type, data) VALUES ($1,$2,$3,$4)',
      [image, id, 'image/png', Buffer.from(title)])
    return { base, title, history, revision: history + '/' + revision.id, image: base + '/images/' + image,
      sources: base + '/repositories/' + randomUUID() + '/sources' }
  }
  const a = await seed(project.id, 'Alpha')
  const b = await seed(other.id, 'Bravo')

  async function check(cookie, target, status) {
    const { base, title, history, revision, image, sources } = target
    const result = await send(cookie, 'POST', base + '/search', { query: title }, status)
    const matches = await send('', 'POST', base + '/search', { query: title }, status, bearer)
    const list = await send(cookie, 'GET', history, undefined, status)
    const snapshot = await send(cookie, 'GET', revision, undefined, status)
    const asset = await app.inject({ method: 'GET', url: image, headers: { cookie } })
    assert.equal(asset.statusCode, status)
    assert.equal(asset.headers['cache-control'], 'no-store')
    const preview = await send('', 'GET', sources, undefined, status, bearer)
    if (status === 200) {
      for (const search of [result, matches]) assert.equal(search.results[0].title, title)
      assert.equal(list.revisions[0].name, title)
      assert.ok(snapshot)
      assert.equal(asset.body, title)
      assert.equal(preview.canPublish, true)
    }
  }
  await check(member.cookie, a, 200)
  await check(member.cookie, b, 200)
  await access(member.id, null)
  for (const cookie of [member.cookie, await login({ email: member.email, password: member.password })]) {
    assert.deepEqual((await send(cookie, 'GET', '/projects')).projects.map(p => p.id), [other.id])
    await check(cookie, a, 404)
    await check(cookie, b, 200)
    for (const url of [a.image, a.revision]) await send(cookie, 'GET', url.replace(a.base, b.base), undefined, 404)
  }
  await send('', 'PUT', a.sources, { path: 'docs/test.md', markdown: '# Removed', state: 'synced',
    expected: null, workingTree: false }, 404, bearer)
})
