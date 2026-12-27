import assert from 'node:assert/strict'
import test from 'node:test'
import { DraftCapture, TabDrafts } from '../src/document-draft.ts'

const scope = { userId: 'a', url: '/projects/p/documents/d', visualsOnly: false }
const body = { generation: '1', snapshot: new Uint8Array([1]), local: false }

test('expiry preserves a pending title and visual forms even if the body was saved', () => {
  const tab = new TabDrafts()
  const active = tab.active = new DraftCapture(scope)
  active.readBody = includeClean => includeClean ? body : undefined
  assert.equal(active.capture(), undefined)
  active.title = { value: 'new', previousTitle: 'old' }
  active.mermaid = { title: 'Flow', source: 'graph LR' }
  active.drawing = { id: 'a' }
  active.readDrawing = () => ({ type: 'excalidraw', title: 'Sketch', scene: '[]' })
  tab.expire()
  tab.expire()
  const saved = tab.find(scope, true)
  assert.deepEqual(saved.title, active.title)
  assert.deepEqual(saved.mermaid, active.mermaid)
  assert.deepEqual(saved.drawing.resume, active.readDrawing())
  assert.equal(saved.body, body)
})

test('a draft cannot cross identity, document, ownership, permissions or explicit logout', () => {
  const tab = new TabDrafts()
  tab.active = new DraftCapture(scope, { body })
  tab.expire()
  for (const change of [{ userId: 'b' }, { url: '/projects/q/documents/d' }, { url: '/projects/p/documents/e' }, { visualsOnly: true }]) {
    assert.equal(tab.find({ ...scope, ...change }, true), undefined)
  }
  assert.equal(tab.find(scope, false), undefined)
  assert.equal(tab.find(scope, true).body, body)
  tab.clear()
  assert.equal(tab.find(scope, true), undefined)
})

for (const denial of [401, 403, 404]) test(`a ${denial} keeps in-flight and queued edits for same-generation recovery`, { timeout: 10000 }, async t => {
  const Y = await import('yjs')
  const { createServer } = await import('vite')
  const vite = await createServer({
    root: new URL('..', import.meta.url).pathname, configFile: false,
    server: { middlewareMode: true, hmr: false, watch: null }, optimizeDeps: { noDiscovery: true },
  })
  t.after(() => vite.close())
  const { connectDocument } = await vite.ssrLoadModule('/src/document-sync.ts')
  const tab = new TabDrafts()
  const server = new Y.Doc()
  const original = globalThis.fetch
  globalThis.window = globalThis
  globalThis.EventSource = class { addEventListener() {} close() {} }
  let generation = '1'
  let writes = 0
  globalThis.fetch = async (_, request) => {
    assert.equal(request.headers['X-DocEnv-User'], scope.userId)
    if (request.method !== 'POST') return Response.json({
      generation, state: Buffer.from(Y.encodeStateAsUpdate(server)).toString('base64'),
    })
    if (++writes === 1) return new Response(null, { status: denial })
    Y.applyUpdate(server, Buffer.from(JSON.parse(request.body).update, 'base64'))
    return new Response(null, { status: 204 })
  }
  let disconnect
  t.after(() => {
    disconnect?.()
    server.destroy()
    globalThis.fetch = original
    delete globalThis.window
    delete globalThis.EventSource
  })

  async function open(draft) {
    disconnect?.()
    const ready = Promise.withResolvers()
    const result = Promise.withResolvers()
    tab.active = new DraftCapture(scope, draft)
    disconnect = connectDocument(scope.url, {
      capture: tab.active, canWrite: () => true, visualsOnly: false,
      onReady: ready.resolve, onLoadError: () => ready.reject(Error('load failed')),
      onParticipants() {},
      onStatus(status) {
        if (status === 'saved' || status === 'blocked') result.resolve(status)
      },
      onRestore: pending => result.resolve(pending ? 'local' : 'replaced'),
      onSessionExpired() { tab.expire(); result.resolve('expired') },
    })
    return { doc: await ready.promise, result: result.promise }
  }
  const first = await open()
  first.doc.getText('body').insert(0, 'unsaved')
  first.doc.getMap('diagrams').set('flow', 'A --> B')
  assert.equal(await first.result, denial === 401 ? 'expired' : 'blocked')
  if (denial !== 401) tab.expire()
  assert.equal(tab.pendingFor(scope.userId, scope.url), true)
  assert.equal(tab.pendingFor('other', scope.url), false)
  assert.equal(tab.find(scope, false), undefined)
  const draft = tab.find(scope, true)
  server.getMap('diagrams').set('other', 'B --> C')
  generation = '2'
  const stale = await open(draft)
  assert.equal(await stale.result, 'local')
  assert.equal(stale.doc.getText('body').toString(), 'unsaved')
  assert.equal(stale.doc.getMap('diagrams').has('other'), false)
  assert.equal(writes, 1)
  generation = '1'
  const resumed = await open(draft)
  assert.equal(await resumed.result, 'saved')
  assert.equal(server.getText('body').toString(), 'unsaved')
  assert.deepEqual(server.getMap('diagrams').toJSON(), { flow: 'A --> B', other: 'B --> C' })
  assert.equal(writes, 2)
})
