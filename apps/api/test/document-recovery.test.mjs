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
