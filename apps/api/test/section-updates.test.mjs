import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import test from 'node:test'
import * as Y from 'yjs'
import { absolutePositionToRelativePosition, initProseMirrorDoc, relativePositionToAbsolutePosition } from '@tiptap/y-tiptap'
import { documentSchema } from '../dist/document-content.js'
import { fixture } from './fixture.mjs'

const paragraph = text => ({ type: 'paragraph', content: [{ type: 'text', text }] })
const heading = level => ({ ...paragraph('Details'), type: 'heading', attrs: { level } })

test('AI updates preserve Yjs links and human work, enforce grants and serialize conflicting writes',
  { skip: !process.env.TEST_DATABASE_URL }, async t => {
  const { db, project, root, editor, viewer, send, restart } = await fixture(t)
  await send(editor, 'PATCH', root + '/ai-policy', { policy: 'direct' }, 204)
  const doc = await send(editor, 'POST', root + '/documents', {}, 201)
  const path = root + '/documents/' + doc.id
  const sync = path + '/collaboration'
  const history = path + '/revisions'
  const policy = root + '/ai-policy'
  const tokens = '/personal-access-tokens'
  const create = (cookie, scope) => send(cookie, 'POST', tokens, { name: 'Docs', projects: [{ projectId: project.id, scope }] }, 201)
  const writer = await create(editor, 'write')
  const reader = await create(viewer, 'read')
  await send(editor, 'PUT', path + '/content', { version: 0, content: { type: 'doc', content: [
    paragraph('Intro'), heading(1), paragraph('Original'), heading(2), paragraph('Linked'), heading(1), paragraph('Other'),
  ] } })
  const read = url => send('', 'GET', url, undefined, 200, 'Bearer ' + writer.secret)
  const { outline } = await read(path + '/outline')
  const url = path + '/sections/' + outline[0].id
  const child = path + '/sections/' + outline[0].children[0].id
  const put = (data, status, target = url, token = writer) =>
    send(editor, 'PUT', target, data, status, 'Bearer ' + token.secret)
  const snapshot = async () => (await send(viewer, 'GET', history)).revisions
  const before = await read(url)
  const y = new Y.Doc()
  Y.applyUpdate(y, Buffer.from((await send(editor, 'GET', sync)).state, 'base64'))
  const fragment = y.getXmlFragment('body')
  const { doc: content, mapping } = initProseMirrorDoc(fragment, documentSchema)
  const pos = content.resolve(0).posAtIndex(4) + 1
  const encode = n => Buffer.from(Y.encodeRelativePosition(absolutePositionToRelativePosition(n, fragment, mapping))).toString('base64')
  const diagramId = randomUUID()
  const linkId = randomUUID()
  y.getMap('diagrams').set(diagramId, { title: 'Linked', source: 'graph TD; A-->B' })
  y.getMap('diagramLinks').set(linkId, { diagramId, from: encode(pos), to: encode(pos + 6) })
  const update = Buffer.from(Y.encodeStateAsUpdate(y)).toString('base64')
  await send(viewer, 'POST', sync, { update }, 403)
  await send(editor, 'POST', sync, { update }, 204)
  const human = await send(editor, 'GET', sync)
  const payload = { expectedLiveVersion: human.liveVersion, body: [paragraph('Updated text')] }
  const prior = await snapshot()
  await send(editor, 'PUT', url, payload, 401)
  await put(payload, 403, url, reader)
  await put({ ...payload, expectedLiveVersion: before.liveVersion }, 409)
  await put(payload, 422, child)
  await put(payload, 404, path + '/sections/' + randomUUID())
  await put({ body: [] }, 400)
  for (const block of [heading(3), { type: 'bogus' }, { type: 'image', attrs: { src: 'https://example.org' } }]) {
    await put({ ...payload, body: [block] }, 422)
  }
  for (const override of [{ documentId: doc.id }, {}]) {
    await send(editor, 'PATCH', policy, { ...override, policy: 'read-only' }, 204)
    await put(payload, 403)
    await send(editor, 'PATCH', policy, { ...override, policy: override.documentId ? 'inherit' : 'direct' }, 204)
  }
  assert.deepEqual(await snapshot(), prior)
  assert.deepEqual(await send(editor, 'GET', sync), human)
  const results = await Promise.all([put(payload, [200,409]), put(payload, [200,409])])
  assert.equal(results.filter(r => r.changed).length, 1)
  const success = results.find(r => r.changed)
  assert.equal(success.liveVersion, String(BigInt(human.liveVersion) + 1n))
  await restart()
  const revisions = await snapshot()
  assert.equal(revisions.length, prior.length + 2)
  const [ai, backup] = revisions
  assert.equal(ai.id, success.revisionId)
  assert.equal(ai.source, 'ai')
  assert.equal(ai.personalTokenId, writer.id)
  assert.equal(ai.sectionId, outline[0].id)
  assert.equal(ai.authorName, 'Editor')
  assert.deepEqual(backup.contributorNames, ['Editor'])
  assert.equal((await send(viewer, 'GET', history + '/' + backup.id)).snapshot, human.state)
  const live = await send(viewer, 'GET', sync)
  assert.equal(live.generation, human.generation)
  assert.equal((await send(viewer, 'GET', history + '/' + ai.id)).snapshot, live.state)
  Y.applyUpdate(y, Buffer.from(live.state, 'base64'))
  const after = initProseMirrorDoc(fragment, documentSchema)
  const link = y.getMap('diagramLinks').get(linkId)
  const resolve = value => relativePositionToAbsolutePosition(y, fragment, Y.decodeRelativePosition(Buffer.from(value,'base64')), after.mapping)
  assert.equal(after.doc.textBetween(resolve(link.from), resolve(link.to)), 'Linked')
  assert.equal(after.doc.textContent, 'IntroDetailsUpdated textDetailsLinkedDetailsOther')
  assert.deepEqual((await read(path + '/outline')).outline, outline)
  assert.deepEqual((await read(url)).body, payload.body)
  const latest = { ...payload, expectedLiveVersion: live.liveVersion }
  assert.deepEqual(await put(latest, 200), { changed: false, liveVersion: live.liveVersion })
  assert.deepEqual(await snapshot(), revisions)
  await db.query("UPDATE project_access_grants SET role='view' WHERE project_id=$1", [project.id])
  await put({ ...latest, body: [] }, 403)
  await send(editor, 'DELETE', tokens + '/' + writer.id, undefined, 204)
  await put(latest, 401)
  y.destroy()
})

test('a failed AI snapshot rolls back the section, backup and pending human schedule', {
  skip: !process.env.TEST_DATABASE_URL,
}, async t => {
  const { db, editor, project, root, send } = await fixture(t)
  await send(editor, 'PATCH', root + '/ai-policy', { policy: 'direct' }, 204)
  const doc = await send(editor, 'POST', root + '/documents', {}, 201)
  const path = root + '/documents/' + doc.id
  await send(editor, 'PUT', path + '/content', { version: 0, content: { type: 'doc', content: [
    heading(1), heading(2), paragraph('Unchanged'),
  ] } })
  const { secret } = await send(editor, 'POST', '/personal-access-tokens', {
    name: 'Write', projects: [{ projectId: project.id, scope: 'write' }],
  }, 201)
  const { outline, liveVersion } = await send(editor, 'GET', path + '/outline')
  const url = path + '/sections/' + outline[0].id
  const rich = paragraph('Important')
  rich.content[0].marks = [{ type: 'bold' }]
  const put = (expectedLiveVersion, body, status) => send('', 'PUT', url, { expectedLiveVersion, body }, status, 'Bearer ' + secret)
  const saved = async () => (await db.query('SELECT * FROM documents WHERE id=$1', [doc.id])).rows[0]
  const before = await saved()
  await db.query("ALTER TABLE document_revisions ADD CONSTRAINT reject_ai CHECK (source <> 'ai')")
  await put(liveVersion, [rich], 500)
  assert.deepEqual(await saved(), before)
  await db.query('ALTER TABLE document_revisions DROP CONSTRAINT reject_ai')
  const updated = await put(liveVersion, [rich], 200)
  assert.deepEqual((await send(editor, 'GET', url)).body, [rich])
  await put(updated.liveVersion, [], 200)
  assert.deepEqual((await send(editor, 'GET', url)).body, [])
  assert.deepEqual((await send(editor, 'GET', path + '/outline')).outline, outline)
})
