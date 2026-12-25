import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import test from 'node:test'
import { promisify } from 'node:util'
import { fixture } from './fixture.mjs'

const options = { skip: !process.env.TEST_DATABASE_URL }
const next = 'a brand new password'

async function resetFixture(t) {
  const f = await fixture(t)
  const { db, send, editor } = f
  const id = async email => (await db.query('SELECT id FROM "user" WHERE email = $1', [email])).rows[0].id
  const secret = url => new URLSearchParams(new URL(url).hash.slice(1)).get('token')
  return { ...f, get app() { return f.app }, secret, viewerId: await id('viewer@example.com'), editorId: await id(f.credentials.email),
    link: async (user, status = 201, cookie = editor) => send(cookie, 'POST', `/workspace/members/${user}/password-reset`, undefined, status),
    check: (token, status = 200) => send('', 'POST', '/password-resets/check', { token }, status),
    redeem: (token, status = 204, password = next) => send('', 'POST', '/password-resets/redeem', { token, password }, status),
    signIn: async (email, password) => (await f.app.inject({ method: 'POST', url: '/auth/sign-in/email', payload: { email, password } })).statusCode,
    role: (user, change) => send(editor, 'PATCH', '/workspace/members/' + user, change, 204),
  }
}

test('a reset link works once and ends every session and credential', options, async t => {
  const f = await resetFixture(t)
  const { db, send, editor, viewer, viewerId, root, project, secret, link, check, redeem, signIn } = f
  const bearer = 'Bearer ' + (await send(viewer, 'POST', '/personal-access-tokens', { name: 'AI', projects: [{ projectId: project.id, scope: 'read' }] }, 201)).secret
  await link(viewerId, 401, '')
  await link(viewerId, 403, viewer)
  await link('missing', 409)
  for (const [url, payload] of [[`/workspace/members/${viewerId}/password-reset`], ['/password-resets/redeem', { token: 'a'.repeat(43), password: next }]]) {
    assert.equal((await f.app.inject({ method: 'POST', url, headers: { cookie: editor, origin: 'https://evil.example' }, payload })).statusCode, 403)
  }
  await send('', 'POST', `/workspace/members/${viewerId}/password-reset`, undefined, 403, bearer)

  const first = secret((await link(viewerId)).url), made = await link(viewerId), token = secret(made.url)
  assert.match(made.url, /^http:\/\/localhost:5173\/reset#token=/)
  const minutes = (new Date(made.expiresAt) - Date.now()) / 60_000
  assert.ok(minutes > 14 && minutes <= 15.1, minutes)
  assert.ok(!JSON.stringify((await db.query('SELECT * FROM password_resets')).rows).includes(token))
  await check(first, 404)
  assert.deepEqual(await check(token), { name: 'Viewer', email: 'viewer@example.com' })
  await send(viewer, 'GET', root)
  for (const bad of ['short', 'x'.repeat(129)]) await redeem(token, 400, bad)
  await redeem('b'.repeat(43), 404)
  await f.restart()

  // Two tabs use the link at the same moment.
  const both = await Promise.all([next, next + '!'].map(password => f.app.inject({ method: 'POST', url: '/password-resets/redeem', payload: { token, password } })))
  assert.deepEqual(both.map(r => r.statusCode).sort(), [204, 404])
  const [won, lost] = both[0].statusCode === 204 ? [next, next + '!'] : [next + '!', next]
  assert.deepEqual([await signIn('viewer@example.com', won), await signIn('viewer@example.com', lost)], [200, 401])
  await redeem(token, 404)
  await check(token, 404)
  await send(viewer, 'GET', root, undefined, 401)
  await send('', 'GET', root, undefined, 401, bearer)
  await send(editor, 'GET', root)
  const cookie = await f.login({ email: 'viewer@example.com', password: won })
  assert.equal((await send(cookie, 'GET', '/projects')).projects.length, 1)

  const late = secret((await link(viewerId)).url)
  await db.query("UPDATE password_resets SET expires_at = now() - interval '1 second'")
  await check(late, 404)
  await redeem(late, 404)
  // Changing the password normally cancels an open link.
  const open = secret((await link(viewerId)).url)
  await send(cookie, 'POST', '/account/password', { currentPassword: won, newPassword: 'chosen by the viewer' }, 204)
  await redeem(open, 404)
})

test('an admin account can only be recovered on the server', options, async t => {
  const f = await resetFixture(t)
  const { db, send, viewer, viewerId, editorId, credentials, secret, link, check, redeem, signIn, role } = f
  await link(editorId, 409)
  // A link made while they were a member stops working when they become an admin.
  const early = secret((await link(viewerId)).url)
  await role(viewerId, { role: 'admin' })
  await redeem(early, 404)
  await link(viewerId, 409)
  await link(editorId, 409, viewer)
  // Neither demoting them nor a round trip through deactivation gets around it.
  await role(viewerId, { role: 'member' })
  await redeem(early, 404)
  await link(viewerId, 409)
  assert.equal((await send(f.editor, 'GET', '/workspace/members')).members.find(m => m.id === viewerId).canReset, false)
  await role(viewerId, { active: false })
  await role(viewerId, { active: true, projects: [] })
  await link(viewerId, 409)

  // A member's link stops working when its maker is no longer an admin, or the member leaves.
  await db.query('UPDATE membership_records SET was_admin = false')
  const byEditor = secret((await link(viewerId)).url)
  await db.query("UPDATE membership_records SET role = 'member' WHERE user_id = $1", [editorId])
  await check(byEditor, 404)
  await db.query("UPDATE membership_records SET role = 'admin' WHERE user_id = $1", [editorId])
  await check(byEditor)
  await role(viewerId, { active: false })
  await redeem(byEditor, 404)
  await link(viewerId, 409)

  const url = new URL(process.env.TEST_DATABASE_URL)
  url.searchParams.set('options', '-c search_path=' + (await db.query('SELECT current_schema() AS name')).rows[0].name)
  const run = (...args) => promisify(execFile)(process.execPath, ['dist/reset-password.js', ...args], { env: { ...process.env, DATABASE_URL: url.href, APP_ORIGIN: 'https://docs.example.com' } })
  for (const args of [[], ['nobody@example.com'], ['viewer@example.com']]) {
    await assert.rejects(run(...args), error => error.code === 1 && !error.stdout && error.stderr.includes(credentials.email))
  }
  const { stdout } = await run(' ' + credentials.email.toUpperCase())
  const made = stdout.match(/https:\/\/docs\.example\.com\/reset#token=\S+/)[0]
  await redeem(secret(made))
  await redeem(secret(made), 404)
  assert.deepEqual([await signIn(credentials.email, next), await signIn(credentials.email, credentials.password)], [200, 401])
  await send(f.editor, 'GET', '/projects', undefined, 401)
})
