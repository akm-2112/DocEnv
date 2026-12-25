import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import test from 'node:test'

const options = { skip: !process.env.TEST_DATABASE_URL }
// The limiter only runs in production, and reads this when it is imported.
process.env.NODE_ENV = 'production'
const { fixture } = await import('./fixture.mjs')
const { createApp } = await import('../dist/app.js')

test('sign-in attempts are counted per visitor, whatever address they claim', options, async t => {
  const f = await fixture(t)
  const url = new URL(process.env.TEST_DATABASE_URL)
  url.searchParams.set('options', '-c search_path=' + (await f.db.query('SELECT current_schema() AS name')).rows[0].name)
  const open = proxyHops => {
    const app = createApp(url.href, { origin: 'http://localhost:5173', secret: randomUUID(), proxyHops })
    t.after(() => app.close())
    return async (remoteAddress, headers, password = 'not the password') => (await app.inject({
      method: 'POST', url: '/auth/sign-in/email', remoteAddress, headers, payload: { email: f.credentials.email, password } })).statusCode
  }
  const repeat = async (count, run) => { const codes = []; for (let i = 0; i < count; i++) codes.push(await run(i)); return codes }
  const limited = [401, 401, 401, 429, 429]

  // Reached directly. Every forwarded address is a claim.
  const direct = open()
  assert.deepEqual(await repeat(5, i => direct('198.51.100.1', { 'x-forwarded-for': `203.0.113.${i}`, 'x-docenv-client-address': `203.0.113.${i}` })), limited)
  assert.equal(await direct('198.51.100.2', {}, f.credentials.password), 200)

  // Behind Nginx, which adds the address it saw to the end.
  const nginx = open(1)
  assert.deepEqual(await repeat(5, i => nginx('172.18.0.4', { 'x-forwarded-for': `203.0.113.${i}, 198.51.100.11` })), limited)
  assert.equal(await nginx('172.18.0.4', { 'x-forwarded-for': '198.51.100.12' }, f.credentials.password), 200)

  // Behind a TLS proxy and Nginx.
  const tls = open(2)
  assert.deepEqual(await repeat(5, i => tls('172.18.0.4', { 'x-forwarded-for': `203.0.113.${i}, 198.51.100.21, 172.18.0.1` })), limited)
  assert.equal(await tls('172.18.0.4', { 'x-forwarded-for': '198.51.100.22, 172.18.0.1' }, f.credentials.password), 200)
  // One IPv6 network counts as one visitor.
  assert.deepEqual(await repeat(5, i => tls('172.18.0.4', { 'x-forwarded-for': `2001:db8:1:1::${i + 1}, 172.18.0.1` })), limited)

  // Someone who reaches the API without the proxy cannot pose as one.
  assert.deepEqual(await repeat(5, i => nginx('198.51.100.31', { 'x-forwarded-for': `203.0.113.${i}` })), limited)
  // Office visitors have private addresses too, and still cannot claim another.
  assert.deepEqual(await repeat(5, i => tls('::ffff:172.18.0.4', { 'x-forwarded-for': `10.9.9.${i}, 192.168.1.5, 172.18.0.1` })), limited)
  assert.equal(await tls('::ffff:172.18.0.4', { 'x-forwarded-for': '192.168.1.6, 172.18.0.1' }, f.credentials.password), 200)

  const { rows } = await f.db.query('SELECT DISTINCT "ipAddress" AS address FROM session')
  assert.deepEqual(rows, [{ address: '' }])
})
