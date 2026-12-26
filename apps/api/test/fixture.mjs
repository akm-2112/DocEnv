import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readdir, readFile } from 'node:fs/promises'
import { Pool } from 'pg'
import { createApp } from '../dist/app.js'
import { initializeWorkspace } from '../dist/initialize-workspace.js'

const connectionString = process.env.TEST_DATABASE_URL
export async function fixture(t, through = Infinity) {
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
  for (const file of (await readdir(migrations)).filter(f => f.endsWith('.sql') && parseInt(f, 10) <= through).sort()) {
    await db.query(await readFile(new URL(file, migrations), 'utf8'))
  }
  const credentials = { email: 'editor@example.com', password: randomUUID() }
  await initializeWorkspace(db, { workspaceName: 'Trial', adminName: 'Editor', ...credentials })
  app = createApp(url.href, auth)
  async function send(cookie, method, url, payload, status = 200, authorization) {
    const response = await app.inject({ method, url, headers: { cookie, origin: auth.origin, ...(authorization ? { authorization } : {}) }, payload })
    assert([status].flat().includes(response.statusCode), response.statusCode + " " + response.body)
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
  return { db, editor, viewer, project, root, send, login, restart, credentials, get app() { return app } }
}
