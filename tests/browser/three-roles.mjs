// Uses a fresh Compose install the way a small team would: an admin, an editor
// and a viewer, each in their own Chrome session.
import { accessRecovery, conflictingTitles, lostAcknowledgement, offlineWriting, offlineTitle, largeWriting } from './save-recovery.mjs'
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
    await admin.getByLabel('Your name').fill('Ada')
    await admin.getByLabel('Email').fill('ada@example.test')
    await admin.getByLabel('Password').fill(password)
    const created = admin.waitForResponse(r => r.request().method() === 'POST' && r.url().endsWith('/setup'))
    await admin.getByRole('button', { name: 'Create workspace' }).click()
    assert.equal((await created).status(), 201)
    await admin.getByRole('link', { name: 'Go to sign in' }).click()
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
      await page.getByLabel('Name').fill(name)
      await page.getByLabel('Email').fill(name.toLowerCase() + '@example.test')
      await page.getByLabel('Password').fill(password)
      await page.getByRole('button', { name: 'Create account and join' }).click()
      await page.locator('.canvas-card').first().waitFor()
    }
  })

  await step('canvas text grows for formatting and stays readable after undo, redo and reload', async () => {
    const label = 'Order processing'
    const text = page => page.locator('.drawing-face span').filter({ hasText: label })
    async function check(page, size) {
      await page.waitForFunction(({ label, size }) => {
        const node = [...document.querySelectorAll('.drawing-face span')].find(el => el.textContent === label)
        return node && getComputedStyle(node).fontSize === size && node.clientHeight > 0 &&
          node.scrollHeight <= node.clientHeight
      }, { label, size }, { timeout: 8000 })
    }
    await editor.locator('.canvas-surface').focus()
    await editor.keyboard.press('t')
    await editor.mouse.click(355, 305)
    await editor.getByLabel('Canvas text', { exact: true }).fill(label)
    await editor.keyboard.press('Control+Enter')
    await check(viewer, '18px')
    await editor.getByRole('button', { name: 'Font size', exact: true }).click()
    await editor.getByRole('button', { name: '36', exact: true }).click()
    await check(editor, '36px')
    await check(viewer, '36px')
    await editor.keyboard.press('Control+z')
    await check(viewer, '18px')
    await editor.keyboard.press('Control+Shift+z')
    await check(viewer, '36px')
    await text(editor).click()
    const corner = editor.locator('[data-resize="se"]')
    await corner.waitFor()
    const handle = await corner.boundingBox()
    const x = handle.x + handle.width / 2, y = handle.y + handle.height / 2
    await editor.mouse.move(x, y)
    await editor.mouse.down()
    await editor.mouse.move(x - 100, y - 48, { steps: 6 })
    await editor.mouse.up()
    await viewer.waitForFunction(() => document.querySelector('.drawing-face span')?.clientWidth < 160)
    await check(viewer, '36px')
    await viewer.reload()
    await check(viewer, '36px')
    assert.equal(await text(viewer).count(), 1)
  })

  const url = `${project}?document=${card.id}`
  await step('the editor writes and everyone sees it without a refresh', async () => {
    for (const page of [admin, viewer, editor]) await page.goto(url)
    await editor.locator('[contenteditable=true]').last().click()
    await editor.keyboard.type('Hello from the editor')
    await editor.getByText('Saved', { exact: true }).first().waitFor()
    for (const page of [admin, viewer]) await page.getByText('Hello from the editor').first().waitFor()
  })

  await step('offline writing survives a cancelled tab close and reconnect', () => offlineWriting(editor))
  await step('a failed title save warns on close and can be retried', () => offlineTitle(editor))

  await step('conflicting titles require an explicit choice', () =>
    conflictingTitles(editor, title => api(admin, 'PATCH', path, 200, { title })))
  await step('a lost save response does not duplicate text', () => lostAcknowledgement(editor))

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

  const { members } = await api(admin, 'GET', project + '/members', 200)
  const member = project + '/members/' + members.find(m => m.name === 'Mya').id
  const access = role => api(admin, role ? 'PUT' : 'DELETE', member, 204, role ? { role } : undefined)
  for (const role of ['view', null]) {
    await step('offline edits survive ' + (role ? 'a downgrade' : 'removal') + ' and require renewed Edit access', async () => {
      await access('edit')
      const doc = await api(admin, 'POST', project + '/documents', 201)
      await editor.goto(project + '?document=' + doc.id)
      await accessRecovery(editor, access, role)
    })
  }

  await step('large writing saves and rejected edits remain downloadable', async () => {
    const extra = await api(admin, 'POST', project + '/documents', 201)
    await admin.goto(project + '?document=' + extra.id)
    await largeWriting(admin)
  })

  assert.deepEqual(errors, [], 'errors in the page')
  console.log('All steps passed.')
} finally {
  await browser.close()
}
