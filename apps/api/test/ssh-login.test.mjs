import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { fixture } from './fixture.mjs'

test('SSH proof binds a single login to the server, key, scopes and current permissions',
  { skip: !process.env.TEST_DATABASE_URL }, async t => {
  const { db, editor, viewer, project, root, send } = await fixture(t)
  await send(editor, 'PATCH', root + '/ai-policy', { policy: 'direct' }, 204)
  const dir = mkdtempSync(join(tmpdir(), 'docenv-trial-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  function keypair(name) {
    const path = join(dir, name)
    execFileSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-f', path])
    return path
  }
  const key = keypair('first')
  const other = keypair('other')
  const publicKey = readFileSync(key + '.pub', 'utf8').trim()
  const base = '/personal-access-tokens'
  const input = { publicKey, name: 'Work laptop', projects: [{ projectId: project.id, scope: 'write', publish: true }] }
  await send(viewer, 'POST', base, input, 403)
  await send(editor, 'POST', base, { ...input, publicKey: 'invalid' }, 400)
  const grant = await send(editor, 'POST', base, input, 201)
  assert(!grant.secret && !grant.publicKey)
  assert.match(grant.fingerprint, /^SHA256:/)
  assert.equal((await send(editor, 'GET', base)).tokens[0].fingerprint, grant.fingerprint)
  await send(editor, 'POST', base, input, 409)
  const challenge = async () => (await send('', 'POST', '/ssh/challenge', { publicKey })).nonce
  const sign = (nonce, file = key, origin = 'http://localhost:5173') => execFileSync('ssh-keygen',
    ['-q', '-Y', 'sign', '-f', file, '-n', 'docenv-login-v1'],
    { encoding: 'utf8', input: ['docenv-login-v1', origin, nonce].join('\n') })
  const verify = (nonce, signature, status) => send('', 'POST', '/ssh/verify', { nonce, signature }, status)
  const bad = await challenge()
  await verify(bad, sign(bad, other), 401)
  await verify(bad, sign(bad), 401)
  const wrongServer = await challenge()
  await verify(wrongServer, sign(wrongServer, key, 'https://different.example'), 401)
  const expired = await challenge()
  await db.query('UPDATE ssh_challenges SET expires_at=now()')
  await verify(expired, sign(expired), 401)
  const nonce = await challenge()
  const signature = sign(nonce)
  const attempts = await Promise.all([verify(nonce, signature, [200,401]), verify(nonce, signature, [200,401])])
  assert.equal(attempts.filter(item => item.secret).length, 1)
  const bearer = 'Bearer ' + attempts.find(item => item.secret).secret
  const get = (path, status=200) => send('', 'GET', path, undefined, status, bearer)
  const identity = await get('/whoami')
  assert.equal(identity.name, 'Editor')
  assert((await send(editor, 'GET', base)).tokens.find(item => item.id === grant.id).lastUsedAt)
  assert(Date.parse(identity.expiresAt) <= Date.now() + 3600000)
  assert.equal((await get(root)).aiAccess, 'write')
  await send(editor, 'PATCH', root + '/ai-policy', { policy: 'read-only' }, 204)
  assert.equal((await get(root)).aiAccess, 'read')
  await send(editor, 'PATCH', root + '/ai-policy', { policy: 'disabled' }, 204)
  await get(root, 403)
  const url = root + '/repositories/' + project.id + '/sources'
  assert.equal((await get(url)).canPublish, true)
  await send('', 'PUT', url, { path: 'docs/a.md', markdown: '# SSH', state: 'synced', workingTree: false, expected: null }, 200, bearer)
  await get(base, 403)
  await send(editor, 'POST', root + '/documents', undefined, 403, bearer)
  await db.query('UPDATE ssh_sessions SET expires_at=now()')
  await get('/whoami', 401)
  const second = await challenge()
  const session = await verify(second, sign(second), 200)
  const pending = await challenge()
  await send(editor, 'DELETE', base + '/' + grant.id, undefined, 204)
  await send('', 'GET', root, undefined, 401, 'Bearer ' + session.secret)
  await verify(pending, sign(pending), 401)
})
