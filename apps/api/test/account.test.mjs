import assert from 'node:assert/strict'
import test from 'node:test'
import { fixture } from './fixture.mjs'

const options = { skip: !process.env.TEST_DATABASE_URL }

test('people see and rename only their own account', options, async t => {
  const f = await fixture(t)
  const { send, editor, viewer, root, app, db } = f
  await send('', 'GET', '/account', undefined, 401)
  const account = await send(viewer, 'GET', '/account')
  assert.deepEqual(Object.keys(account).sort(), ['admin', 'email', 'joinedAt', 'name', 'otherSessions'])
  assert.deepEqual([account.name, account.email, account.admin, account.otherSessions], ['Viewer', 'viewer@example.com', false, 0])
  assert.equal((await send(editor, 'GET', '/account')).admin, true)

  assert.deepEqual(await send(viewer, 'PATCH', '/account', { name: '  မောင်မောင်  ' }), { name: 'မောင်မောင်' })
  for (const body of [null, {}, { name: ' ' }, { name: 'a\nb' }, { name: 'a\u0000' }, { name: 'x'.repeat(121) }, { name: 'New', email: 'new@example.com' }, { name: 'New', image: 'https://example.com/a.png' }]) {
    await send(viewer, 'PATCH', '/account', body, 400)
  }
  assert.equal((await send(viewer, 'GET', '/account')).name, 'မောင်မောင်')
  assert.equal((await send(viewer, 'GET', '/auth/get-session')).user.name, 'မောင်မောင်')
  assert.equal((await send(editor, 'GET', '/account')).name, 'Editor')

  // History shows the current name.
  const doc = await send(editor, 'POST', root + '/documents', {}, 201)
  await send(editor, 'POST', root + '/documents/' + doc.id + '/revisions', { name: 'First' }, 201)
  await send(editor, 'PATCH', '/account', { name: 'Ada' })
  assert.match(JSON.stringify(await send(viewer, 'GET', root + '/documents/' + doc.id + '/revisions')), /"Ada"/)

  const { rows: [{ id }] } = await db.query("SELECT id FROM \"user\" WHERE email = 'viewer@example.com'")
  const request = (method, url, headers, payload) => app.inject({ method, url, headers: { cookie: editor, ...headers }, payload })
  // Another tab signed in as someone else. Do not change the wrong account.
  assert.equal((await request('PATCH', '/account', { 'x-docenv-user': id }, { name: 'Wrong' })).statusCode, 401)
  for (const [method, url, body] of [['PATCH', '/account', { name: 'Evil' }], ['POST', '/account/password', { currentPassword: 'a', newPassword: 'x'.repeat(12) }], ['DELETE', '/account/sessions']]) {
    assert.equal((await request(method, url, { origin: 'https://evil.example' }, body)).statusCode, 403)
    assert.equal((await request(method, url, { authorization: 'Bearer docenv_pat_x' }, body)).statusCode, 403)
  }
  assert.equal((await send(editor, 'GET', '/account')).name, 'Ada')
})

test('a password change needs the current one and ends every other session', options, async t => {
  const f = await fixture(t)
  const { send, login, editor, viewer, credentials, project, db } = f
  const other = await login(credentials)
  const token = 'Bearer ' + (await send(editor, 'POST', '/personal-access-tokens', { name: 'AI', projects: [{ projectId: project.id, scope: 'read' }] }, 201)).secret
  const change = (cookie, currentPassword, newPassword) => f.app.inject({ method: 'POST', url: '/account/password', headers: { cookie, origin: 'http://localhost:5173' }, payload: { currentPassword, newPassword } })
  const next = 'a brand new password'
  for (const [current, password] of [['wrong', next], [credentials.password, 'short'], [credentials.password, 'x'.repeat(129)], [credentials.password, credentials.password]]) {
    const refused = await change(editor, current, password)
    assert.equal(refused.statusCode, 400, refused.body)
    assert.equal(refused.cookies.length, 0)
  }
  assert.equal((await send(editor, 'GET', '/account')).otherSessions, 1)
  assert.equal((await change('', credentials.password, next)).statusCode, 401)

  const changed = await change(editor, credentials.password, next)
  assert.deepEqual([changed.statusCode, changed.body], [204, ''])
  assert.ok(changed.cookies.every(c => c.httpOnly))
  const fresh = changed.cookies.map(c => c.name + '=' + c.value).join('; ')
  for (const old of [editor, other]) await send(old, 'GET', '/account', undefined, 401)
  assert.equal((await send(fresh, 'GET', '/account')).otherSessions, 0)
  await send(viewer, 'GET', '/account')
  await send('', 'GET', '/projects/' + project.id, undefined, 200, token)
  assert.equal((await f.app.inject({ method: 'POST', url: '/auth/sign-in/email', payload: credentials })).statusCode, 401)
  await login({ ...credentials, password: next })
  assert.equal((await db.query('SELECT count(*) FROM account WHERE password IS NOT NULL')).rows[0].count, '2')
})

test('signing in at another address names the right one', options, async t => {
  const { app, credentials } = await fixture(t)
  const signIn = origin => app.inject({ method: 'POST', url: '/auth/sign-in/email', headers: { origin }, payload: credentials })
  const wrong = await signIn('http://other.example.test')
  assert.equal(wrong.statusCode, 403)
  assert.equal(wrong.json().code, 'WRONG_ADDRESS')
  assert.equal(wrong.cookies.length, 0)
  assert.equal((await signIn(wrong.json().address)).statusCode, 200)
})

test('signing out other devices keeps this one', options, async t => {
  const { send, login, editor, viewer, credentials } = await fixture(t)
  const [phone, laptop] = [await login(credentials), await login(credentials)]
  assert.equal((await send(editor, 'GET', '/account')).otherSessions, 2)
  await send(editor, 'DELETE', '/account/sessions', undefined, 204)
  for (const old of [phone, laptop]) await send(old, 'GET', '/projects', undefined, 401)
  assert.equal((await send(editor, 'GET', '/account')).otherSessions, 0)
  await send(viewer, 'GET', '/account')
})
