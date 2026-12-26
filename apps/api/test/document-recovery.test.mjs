import assert from 'node:assert/strict'
import test from 'node:test'
import { fixture } from './fixture.mjs'

test('recovery checks current edit access and rejects a switched browser account', {
  skip: !process.env.TEST_DATABASE_URL,
}, async t => {
  const { app, editor, viewer, root, send } = await fixture(t)
  const doc = await send(editor, 'POST', root + '/documents', {}, 201)
  const path = root + '/documents/' + doc.id
  const { user } = await send(editor, 'GET', '/auth/get-session')
  const check = async (cookie, expectedUser, status, method = 'GET') => {
    const result = await app.inject({
      method, url: method === 'PATCH' ? path : path + '/collaboration',
      headers: { cookie, 'x-docenv-user': expectedUser, 'x-docenv-recover': '1' },
      payload: method === 'PATCH' ? { title: 'Wrong account' } : undefined,
    })
    assert.equal(result.statusCode, status)
  }
  await check(editor, user.id, 200)
  await check(viewer, (await send(viewer, 'GET', '/auth/get-session')).user.id, 404)
  await check(viewer, user.id, 401)
  await check(editor, 'another-account', 401, 'PATCH')
  await check(editor, 'another-account', 401, 'POST')
  await send(viewer, 'GET', path + '/collaboration')
})

test('large Yjs saves fit the transport and oversized merges leave the last save intact', {
  skip: !process.env.TEST_DATABASE_URL,
}, async t => {
  const Y = await import('yjs')
  const { editor, viewer, root, send } = await fixture(t)
  const card = await send(editor, 'POST', root + '/documents', {}, 201)
  const path = root + '/documents/' + card.id + '/collaboration'
  const seed = await send(editor, 'GET', path)
  const doc = new Y.Doc()
  t.after(() => doc.destroy())
  Y.applyUpdate(doc, Buffer.from(seed.state, 'base64'))
  const text = new Y.XmlText()
  const paragraph = new Y.XmlElement('paragraph')
  const change = edit => {
    const before = Y.encodeStateVector(doc)
    edit()
    return { generation: seed.generation, update: Buffer.from(Y.encodeStateAsUpdate(doc, before)).toString('base64') }
  }
  const large = change(() => {
    doc.getXmlFragment('body').push([paragraph])
    paragraph.push([text])
    text.insert(0, 'က'.repeat(600_000))
  })
  assert.ok(large.update.length > 1024 * 1024)
  await send(viewer, 'POST', path, large, 403)
  await send(editor, 'POST', path, large, 204)
  const saved = await send(viewer, 'GET', path)
  assert.ok(Buffer.from(saved.state, 'base64').length >= 1_800_000)
  const extra = change(() => text.insert(text.length, 'a'.repeat(350_000)))
  const failure = await send(editor, 'POST', path, extra, 413)
  assert.equal(failure.code, 'DOCUMENT_TOO_LARGE')
  await send(editor, 'POST', path, { update: 'A'.repeat(3 * 1024 * 1024) }, 413)
  assert.deepEqual(await send(viewer, 'GET', path), saved)
})
