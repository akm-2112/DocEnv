import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

async function cancelClose(page) {
  const warning = page.waitForEvent('dialog', { timeout: 5000 })
  await page.close({ runBeforeUnload: true })
  const dialog = await warning
  assert.equal(dialog.type(), 'beforeunload')
  await dialog.dismiss()
  assert.equal(page.isClosed(), false)
}

async function draft(page) {
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download draft' }).click()
  const file = await download
  assert.match(file.suggestedFilename(), /draft\.md$/)
  return readFile(await file.path(), 'utf8')
}

export async function offlineWriting(page) {
  const body = page.locator('.rich-document[contenteditable=true]')
  await body.click()
  await page.keyboard.press('Control+End')
  await page.context().setOffline(true)
  try {
    await page.keyboard.insertText(' Offline sentence.')
    await page.getByText(/Retrying unsaved changes/).waitFor()
    await cancelClose(page)
    await page.keyboard.insertText(' Still here.')
    assert.match(await draft(page), /Offline sentence\. Still here\./)
  } finally {
    await page.context().setOffline(false)
  }
  await page.locator('.content-save').filter({ hasText: /^Saved$/ }).waitFor()
  await page.reload()
  await body.filter({ hasText: 'Offline sentence. Still here.' }).waitFor()
}

export async function largeWriting(page) {
  const body = page.locator('.rich-document[contenteditable=true]')
  const result = () => page.waitForResponse(r =>
    r.url().endsWith('/collaboration') && r.request().method() === 'POST', { timeout: 30000 })
  await body.click()
  const accepted = result()
  await body.evaluate(node => {
    const clipboardData = new DataTransfer()
    clipboardData.setData('text/plain', 'writing '.repeat(112500) + 'Saved marker')
    node.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }))
  })
  assert.equal((await accepted).status(), 204)
  await page.locator('.content-save').filter({ hasText: /^Saved$/ }).waitFor()
  const rejected = result()
  await page.keyboard.insertText(' writing'.repeat(160000) + 'Rejected marker')
  assert.equal((await rejected).status(), 413)
  await page.getByText(/Too large to save/).waitFor()
  await cancelClose(page)
  const writing = await draft(page)
  assert.ok(writing.includes('Saved marker') && writing.includes('Rejected marker'))
  assert.equal(await body.count(), 0)
}

export async function offlineTitle(page) {
  const title = page.getByRole('textbox', { name: 'Document title' })
  await title.click()
  await page.context().setOffline(true)
  try {
    await title.fill('Offline title')
    await page.getByText('Couldn’t save the title. Try again.').waitFor()
    await cancelClose(page)
    assert.equal(await title.inputValue(), 'Offline title')
  } finally {
    await page.context().setOffline(false)
  }
  const saved = page.waitForResponse(r => r.request().method() === 'PATCH' && r.ok())
  await page.getByRole('button', { name: 'Retry title' }).click()
  await saved
  await page.waitForFunction(() => window.dispatchEvent(new Event('beforeunload', { cancelable: true })))
  await page.reload()
  await page.waitForFunction(() => document.querySelector('[aria-label="Document title"]')?.value === 'Offline title')
}

export async function accessRecovery(page, access, role) {
  const body = page.locator('.rich-document[contenteditable=true]')
  const title = page.getByRole('textbox', { name: 'Document title' })
  const action = name => page.getByRole('button', { name, exact: true })
  await body.click()
  await page.context().setOffline(true)
  try {
    await page.keyboard.insertText('Unsent sentence')
    await page.getByText(/Retrying unsaved/).waitFor()
    await title.fill('Unsent title')
    await access(role)
  } finally {
    await page.context().setOffline(false)
  }
  await action('Check access').waitFor()
  assert.equal(await page.getByText('Unsent sentence').count(), 0)
  assert.equal(await action('Recover draft').count(), 0)
  await cancelClose(page)
  await access('edit')
  if (!role) await action('Check access').click()
  await action('Recover draft').click()
  await body.filter({ hasText: 'Unsent sentence' }).waitFor()
  await page.waitForFunction(() => window.dispatchEvent(new Event('beforeunload', { cancelable: true })))
  await page.reload()
  await body.filter({ hasText: 'Unsent sentence' }).waitFor()
  assert.equal(await title.inputValue(), 'Unsent title')
}

export async function conflictingTitles(page, rename) {
  const title = page.getByRole('textbox', { name: 'Document title' })
  const action = name => page.getByRole('button', { name, exact: true })
  for (const keep of [false, true]) {
    const other = keep ? 'Second remote title' : 'First remote title'
    await title.click()
    await page.context().setOffline(true)
    try {
      await title.fill('My local title')
      await action('Retry title').waitFor()
      await rename(other)
    } finally {
      await page.context().setOffline(false)
    }
    await action('Retry title').click()
    await action('Use saved title').waitFor()
    assert.equal(await title.inputValue(), 'My local title')
    await cancelClose(page)
    await action(keep ? 'Save my title' : 'Use saved title').click()
    await page.waitForFunction(() => window.dispatchEvent(new Event('beforeunload', { cancelable: true })))
    await page.reload()
    await page.locator('.rich-document[contenteditable=true]').waitFor()
    assert.equal(await title.inputValue(), keep ? 'My local title' : other)
  }
}

export async function lostAcknowledgement(page) {
  const body = page.locator('.rich-document[contenteditable=true]')
  await body.click()
  await page.keyboard.press('Control+End')
  // Commit the first write but lose the response. The retry must be idempotent.
  let committed = false
  const pattern = '**/collaboration'
  const interrupt = async route => {
    if (committed || route.request().method() !== 'POST') return route.continue()
    const reply = await route.fetch()
    committed = reply.ok()
    await route.abort()
  }
  await page.route(pattern, interrupt)
  try {
    await page.keyboard.insertText(' Once only.')
    await page.getByText(/Retrying unsaved/).waitFor()
    assert.ok(committed)
    await page.keyboard.insertText(' Queued edit.')
    await page.locator('.content-save').filter({ hasText: /^Saved$/ }).waitFor()
  } finally {
    await page.unroute(pattern, interrupt)
  }
  await page.reload()
  await body.filter({ hasText: 'Once only. Queued edit.' }).waitFor()
  assert.equal((await body.innerText()).split('Once only.').length, 2)
}
