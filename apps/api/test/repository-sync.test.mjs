import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { repositoryMarkdown } from '../dist/repository-markdown.js'
import { fixture } from './fixture.mjs'

test('repository ownership, revision atomicity and pending publications', { skip: !process.env.TEST_DATABASE_URL }, async t => {
  const { db, send, editor, viewer, project, root, restart } = await fixture(t)
  const token = async (cookie, scope) => 'Bearer ' + (await send(cookie, 'POST', '/personal-access-tokens',
    { name: 'Sync', projects: [{ projectId: project.id, scope, publish: scope === 'write' }] }, 201)).secret
  const read = await token(viewer, 'read')
  const write = await token(editor, 'write')
  const url = root + '/repositories/' + randomUUID() + '/sources'
  const current = async () => {
    const [s] = (await send('', 'GET', url, undefined, 200, read)).sources
    return { path: s.path, publishedHash: s.publishedHash, gitHash: s.gitHash ?? '', state: s.state }
  }
  const first = { path: 'docs/one.md', markdown: '# One\n\n[\x60link\x60](two.md)', workingTree: false, state: 'synced', expected: null }
  const put = (patch, status = 200) => send('', 'PUT', url, { ...first, ...patch }, status, write)
  await send(editor, 'PUT', url, first, 403, read)
  await put({ path: '../outside.md' }, 400)
  await put({ markdown: '<script>alert(1)</script>' }, 422)
  const { documentId, revisionId } = await put({})
  assert.ok(revisionId)
  const doc = root + '/documents/' + documentId
  await put({}, 409)
  const original = await current()
  assert.equal((await put({ expected: original })).revisionId, undefined)
  const card = (await send(editor, 'GET', root)).documents[0]
  assert.equal(card.repository.path, first.path)
  assert.equal((await send('', 'GET', root, undefined, 200, write)).documents[0].aiAccess, 'read')
  const live = await send(viewer, 'GET', doc + '/collaboration')
  for (const cookie of [viewer, editor]) {
    await send(cookie, 'POST', doc + '/collaboration', { update: live.state }, 403)
  }
  await send(editor, 'PATCH', doc, { title: 'Change' }, 403)
  await send(editor, 'PUT', doc + '/content', { version: 1, content: { type: 'doc', content: [{ type: 'paragraph' }] } }, 403)
  const section = (await send(editor, 'GET', doc + '/outline')).outline[0]
  await send('', 'PUT', doc + '/sections/' + section.id, { expectedLiveVersion: live.liveVersion, body: [] }, 403, write)
  const next = await put({ markdown: '# Two', expected: original, workingTree: true })
  assert.equal(next.documentId, documentId)
  const pending = await current()
  await put({ expected: original }, 409)
  await put({ expected: pending }, 409)
  await put({ expected: pending, state: 'missing', markdown: undefined }, 409)
  await put({ expected: pending, markdown: '# Two' })
  await put({ expected: await current(), state: 'paused', markdown: undefined })
  await put({ expected: await current(), state: 'missing', markdown: undefined })
  await put({ expected: await current(), markdown: '# Two' })
  await restart()
  const saved = (await send(viewer, 'GET', root)).documents[0]
  assert.notEqual(saved.updatedAt, card.updatedAt)
  assert.deepEqual(saved, { ...card, title: 'Two', preview: 'Two', updatedAt: saved.updatedAt })
  assert.notEqual((await send(editor, 'GET', doc + '/collaboration')).generation, live.generation)
  const rows = (await db.query('SELECT id, source, title FROM document_revisions ORDER BY revision_number')).rows
  assert.deepEqual(rows, [{ id: revisionId, source: 'sync', title: 'One' }, { id: next.revisionId, source: 'sync', title: 'Two' }])
})

test('unique section anchors survive repository updates', async () => {
  const { repositoryMarkdown } = await import('../dist/repository-markdown.js')
  const first = repositoryMarkdown('guide.md', '# Guide\n\n## Setup\n\nOld')
  const old = JSON.parse(first.content)
  const next = repositoryMarkdown('guide.md', '# Guide\n\n## New\n\n## Setup\n\nChanged', old)
  assert.equal(JSON.parse(next.content).content[2].attrs.sectionId, old.content[1].attrs.sectionId)
})

test('the CLI preview warns about the same Markdown the server rejects', () => {
  const cases = JSON.parse(readFileSync(new URL('../../cli/internal/docsync/testdata/markdown.json', import.meta.url), 'utf8'))
  for (const { name, markdown, line } of cases) assert.equal(!!repositoryMarkdown('a.md', markdown), line === 0, name)
})
