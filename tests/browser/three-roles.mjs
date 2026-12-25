// Uses a fresh Compose install the way a small team would: an admin, an editor
// and a viewer, each in their own Chrome session.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { chromium } from 'playwright-core'

const root = new URL('../../', import.meta.url)
const logs = execFileSync('docker', ['compose', 'logs', '--no-color', 'api'], { cwd: root, encoding: 'utf8' })
const setup = logs.match(/DocEnv setup: (\S+)/)?.[1]
assert(setup, 'No setup link. This test needs a new, empty install.')
const origin = new URL(setup).origin
const password = randomUUID()
const errors = []
const browser = await chromium.launch({ channel: 'chrome' })

async function session(name) {
  const context = await browser.newContext({ baseURL: origin, extraHTTPHeaders: { Origin: origin } })
  context.setDefaultTimeout(15_000)
  const page = await context.newPage()
  page.on('pageerror', error => errors.push(`${name}: ${error.message}`))
  return page
}
async function api(page, method, path, status, data) {
  const response = await page.request.fetch('/api' + path, { method, data })
  assert.equal(response.status(), status, `${method} ${path}`)
  return response.json().catch(() => null)
}
async function step(name, run) {
  await run()
  console.log('ok', name)
}

try {
  const admin = await session('admin'), editor = await session('editor'), viewer = await session('viewer')
  let project, card, path

  await step('an admin sets up the workspace and signs in', async () => {
    await admin.goto(setup)
    await admin.getByLabel('Workspace name').fill('Sample team')
    await admin.getByLabel('Admin name').fill('Ada')
    await admin.getByLabel('Email').fill('ada@example.test')
    await admin.getByLabel('Password').fill(password)
    const created = admin.waitForResponse(r => r.request().method() === 'POST' && r.url().endsWith('/setup'))
    await admin.getByRole('button', { name: 'Create workspace' }).click()
    assert.equal((await created).status(), 201)
    await admin.goto('/')
    await admin.getByLabel('Email').fill('ada@example.test')
    await admin.getByLabel('Password').fill(password)
    await admin.getByRole('button', { name: 'Sign in' }).click()
    await admin.getByRole('heading', { name: 'Projects' }).waitFor()
  })

  await step('the admin creates a project and a document', async () => {
    await admin.getByRole('button', { name: 'Create project' }).click()
    await admin.getByLabel('Project name').fill('Handbook')
    await admin.getByRole('dialog').getByRole('button', { name: 'Create project', exact: true }).click()
    await admin.waitForURL('**/projects/*')
    project = '/projects/' + admin.url().split('/').at(-1)
    card = await api(admin, 'POST', project + '/documents', 201)
    path = `${project}/documents/${card.id}`
  })

  await step('an editor and a viewer join from invite links', async () => {
    for (const [page, name, role] of [[editor, 'Mya', 'edit'], [viewer, 'Zaw', 'view']]) {
      await page.goto((await api(admin, 'POST', project + '/invites', 201, { role })).url)
      await page.getByRole('button', { name: 'Create account' }).click()
      await page.getByLabel('Name').fill(name)
      await page.getByLabel('Email').fill(name.toLowerCase() + '@example.test')
      await page.getByLabel('Password').fill(password)
      await page.getByRole('button', { name: 'Create account and join' }).click()
      await page.locator('.canvas-card').first().waitFor()
    }
  })

  const url = `${project}?document=${card.id}`
  await step('the editor writes and everyone sees it without a refresh', async () => {
    for (const page of [admin, viewer, editor]) await page.goto(url)
    await editor.locator('[contenteditable=true]').last().click()
    await editor.keyboard.type('Hello from the editor')
    await editor.getByText('Saved', { exact: true }).first().waitFor()
    for (const page of [admin, viewer]) await page.getByText('Hello from the editor').first().waitFor()
  })

  const write = async (page, status) => {
    const { version, content } = await api(admin, 'GET', path + '/content', 200)
    await api(page, 'PUT', path + '/content', status, { version, content })
  }
  await step('the viewer can read but not change anything', async () => {
    assert.equal(await viewer.locator('[contenteditable=true]').count(), 0)
    await write(viewer, 403)
    await api(viewer, 'POST', project + '/documents', 403)
    await api(viewer, 'POST', project + '/invites', 403, { role: 'edit' })
  })

  await step('people cannot reach a project they were not invited to', async () => {
    const other = await api(admin, 'POST', '/projects', 201, { name: 'Private' })
    for (const page of [editor, viewer]) await api(page, 'GET', '/projects/' + other.id, 404)
  })

  await step('changing the editor to View stops their open tab and their next save', async () => {
    await write(editor, 200)
    await admin.goto(project)
    await admin.getByRole('button', { name: 'Settings', exact: true }).click()
    await admin.getByRole('navigation', { name: 'Settings' }).getByRole('button', { name: 'Project members' }).click()
    await admin.getByLabel('Access for Mya').selectOption('view')
    await editor.waitForFunction(() => !document.querySelector('[contenteditable=true]'))
    await write(editor, 403)
    await editor.getByText('Hello from the editor').first().waitFor()
  })

  assert.deepEqual(errors, [], 'errors in the page')
  console.log('All steps passed.')
} finally {
  await browser.close()
}
