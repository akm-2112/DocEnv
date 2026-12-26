import assert from 'node:assert/strict'
import test from 'node:test'
import { fixture } from './fixture.mjs'

test('personal token scopes, current grants, policies and revocation', { skip: !process.env.TEST_DATABASE_URL }, async t => {
  const { db, send, editor, viewer, root, project, restart } = await fixture(t)
  await send(editor, 'PATCH', root + '/ai-policy', { policy: 'direct' }, 204)
  const base = '/personal-access-tokens'
  const create = (scope = 'read', projectId = project.id) => ({ name: 'Docs agent', projects: [{ projectId, scope }] })
  const doc = await send(editor, 'POST', root + '/documents', {}, 201)
  const path = root + '/documents/' + doc.id
  const heading = { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Example' }] }
  await send(editor, 'PUT', path + '/content', { content: { type: 'doc', content: [heading] }, version: 0 })
  const other = await send(editor, 'POST', '/projects', { name: 'Other' }, 201)
  await send(editor, 'PATCH', '/projects/' + other.id + '/ai-policy', { policy: 'direct' }, 204)
  await send('', 'POST', base, create(), 401)
  await send(viewer, 'POST', base, create('write'), 403)
  await send(viewer, 'POST', base, create('read', other.id), 403)
  await send(editor, 'POST', base, { ...create(), days: 0 }, 400)
  const read = await send(viewer, 'POST', base, create(), 201)
  const write = await send(editor, 'POST', base, create('write'), 201)
  const bearer = (token, method, url, payload, status = 200, cookie = '') =>
    send(cookie, method, url, payload, status, 'Bearer ' + token.secret)
  const get = (token, url, status) => bearer(token, 'GET', url, undefined, status)
  await send(editor, 'GET', '/whoami', undefined, 401)
  const identity = await get(write, '/whoami')
  assert.deepEqual(Object.keys(identity).sort(), ['expiresAt', 'id', 'name'])
  assert.equal(identity.name, 'Editor')
  assert.equal(identity.expiresAt, write.expiresAt)
  assert.equal((await bearer(read, 'GET', '/whoami', undefined, 200, editor)).name, 'Viewer')
  const list = await send(editor, 'GET', base)
  assert.equal(list.tokens.length, 1)
  assert(!JSON.stringify(list).includes(write.secret))
  assert.equal((await db.query('SELECT octet_length(digest) AS size FROM personal_access_tokens WHERE id = $1', [write.id])).rows[0].size, 32)
  await restart()
  assert.equal((await get(write, '/projects')).projects.length, 1)
  await bearer(write, 'GET', '/projects/' + other.id, undefined, 404, editor)
  await bearer({ secret: 'invalid' }, 'GET', root, undefined, 401, editor)
  assert.equal((await get(read, root)).documents[0].aiAccess, 'read')
  assert.equal((await get(write, root)).documents[0].aiAccess, 'write')
  assert.deepEqual(await get(read, path + '/related'), { documents: [] })
  const sources = '/repositories/' + doc.id + '/sources'
  await send(editor, 'GET', root + sources, undefined, 401)
  await get(write, '/projects/' + other.id + sources, 404)
  await get(read, root + '/repositories/invalid/sources', 404)
  const hash = 'a'.repeat(64)
  await db.query(
    `INSERT INTO repository_sources (project_id, repository_id, path, document_id, published_hash, state)
     VALUES ($1, $2, 'docs/example.md', $2, $3, 'synced')`, [project.id, doc.id, hash])
  assert.deepEqual(await get(read, root + sources), {
    canPublish: false, sources: [{ path: 'docs/example.md', publishedHash: hash, gitHash: null, state: 'synced' }],
  })
  assert.deepEqual(await get(write, root + '/repositories/' + other.id + '/sources'), { canPublish: false, sources: [] })
  await db.query("DELETE FROM repository_sources WHERE document_id = $1", [doc.id])
  const neighbor = await send(editor, 'POST', root + '/documents', {}, 201)
  const connection = { first: { id: doc.id }, second: { id: neighbor.id }, direction: 'forward', route: 'straight',
    label: 'Explains', style: { color: 'neutral', stroke: 'solid', weight: 2 } }
  await send(editor, 'PUT', root + '/canvas/drawings', { drawings: [], connections: [{ id: neighbor.id, version: null, connection }] }, 204)
  assert.deepEqual((await get(read, path + '/related')).documents, [
    { id: neighbor.id, title: neighbor.title, label: 'Explains' },
  ])
  assert.equal((await get(write, root + '/documents/' + neighbor.id + '/related')).documents[0].id, doc.id)
  await get(read, '/projects/' + other.id + '/documents/' + doc.id + '/related', 404)
  const outline = await get(read, path + '/outline')
  const passage = path + '/passage?from=1&to=5'
  const excerpt = await get(read, passage)
  assert.equal(excerpt.text, 'Exam')
  assert.equal(excerpt.sectionId, outline.outline[0].id)
  assert.deepEqual(await send(editor, 'GET', passage), excerpt)
  await get(read, passage + '&liveVersion=0', 409)
  await get(read, path + '/passage?from=1&to=99999', 400)
  await get(read, '/projects/' + other.id + '/documents/' + doc.id + '/passage?from=1&to=5', 404)
  assert.equal((await get(read, path + '/sections/' + outline.outline[0].id)).section.title, 'Example')
  assert.equal((await get(write, path + '/content')).content.type, 'doc')
  assert.equal((await bearer(read, 'POST', root + '/search', { query: 'Example' })).results.length, 1)
  for (const [method, url] of [['POST', base], ['GET', base], ['DELETE', base + '/' + write.id],
    ['POST', path + '/revisions/' + doc.id + '/restore'], ['POST', path + '/collaboration'],
    ['GET', path + '/collaboration/events'], ['PATCH', path], ['PATCH', root + '/ai-policy'],
    ['POST', root + '/documents'], ['POST', root + '/invites']]) {
    await bearer(write, method, url, undefined, 403, editor)
  }
  const policy = root + '/ai-policy'
  await send(viewer, 'PATCH', policy, { policy: 'direct' }, 403)
  await send(editor, 'PATCH', policy, { policy: 'read-only', documentId: doc.id }, 204)
  assert.equal((await get(write, root)).documents[0].aiAccess, 'read')
  assert.equal((await get(write, root)).aiAccess, 'write')
  await send(editor, 'PATCH', policy, { policy: 'read-only' }, 204)
  await send(editor, 'PATCH', policy, { policy: 'inherit', documentId: doc.id }, 204)
  await send(editor, 'PATCH', policy, { policy: 'direct', documentId: doc.id }, 400)
  assert.equal((await get(write, root)).documents[0].aiAccess, 'read')
  await send(editor, 'PATCH', path, { title: 'Human edit' })
  await send(editor, 'PATCH', policy, { policy: 'direct' }, 204)
  const mixed = await send(editor, 'POST', base, { name: 'Mixed', projects: [
    { projectId: project.id, scope: 'read' }, { projectId: other.id, scope: 'write' },
  ] }, 201)
  assert.equal((await get(mixed, root)).aiAccess, 'read')
  assert.equal((await get(mixed, '/projects/' + other.id)).aiAccess, 'write')
  await db.query("UPDATE project_access_grants SET role = 'view' WHERE project_id = $1", [project.id])
  assert.equal((await get(write, root)).aiAccess, 'read')
  await db.query('DELETE FROM project_access_grants WHERE project_id = $1', [project.id])
  await get(read, path + '/outline', 404)
  assert.equal((await get(read, '/projects')).projects.length, 0)
  await send(viewer, 'DELETE', base + '/' + write.id, undefined, 404)
  await send(editor, 'DELETE', base + '/' + write.id, undefined, 204)
  await get(write, root, 401)
  await get(write, '/whoami', 401)
  await db.query('UPDATE personal_access_tokens SET expires_at = now() WHERE id = $1', [mixed.id])
  await get(mixed, root, 401)
  await get(mixed, '/whoami', 401)
})

test('credentials record their last use without waiting for a writer', { skip: !process.env.TEST_DATABASE_URL }, async t => {
  const { db, send, editor, project, root } = await fixture(t)
  await send(editor, 'PATCH', root + '/ai-policy', { policy: 'direct' }, 204)
  const base = '/personal-access-tokens'
  const make = () => send(editor, 'POST', base, { name: 'Agent', projects: [{ projectId: project.id, scope: 'read' }] }, 201)
  const [token, unused] = [await make(), await make()]
  assert.equal(token.lastUsedAt, null)
  const read = (status = 200, secret = token.secret) => send('', 'GET', root, undefined, status, 'Bearer ' + secret)
  const used = async id => (await send(editor, 'GET', base)).tokens.find(item => item.id === id).lastUsedAt
  const age = minutes => db.query("UPDATE personal_access_tokens SET last_used_at = now() - $2 * interval '1 minute' WHERE id = $1", [token.id, minutes])

  await read()
  assert(Date.now() - Date.parse(await used(token.id)) < 60_000)
  assert.equal(await used(unused.id), null)
  await age(3)
  const recent = await used(token.id)
  await read()
  assert.equal(await used(token.id), recent)

  await age(10)
  const old = await used(token.id)
  const writer = await db.connect()
  try {
    await writer.query('BEGIN')
    await writer.query('SELECT 1 FROM personal_access_tokens WHERE id = $1 FOR SHARE', [token.id])
    await read()
    assert.equal(await used(token.id), old)
  } finally {
    await writer.query('ROLLBACK')
    writer.release()
  }
  await Promise.all(Array.from({ length: 5 }, () => read()))
  assert(Date.parse(await used(token.id)) > Date.parse(old))

  await age(10)
  await db.query('UPDATE personal_access_tokens SET expires_at = now() WHERE id = $1', [token.id])
  await read(401)
  assert(Date.now() - Date.parse(await used(token.id)) > 9 * 60_000)
})
