import assert from 'node:assert/strict'
import test from 'node:test'
import { defaultStyle, drawingBox, drawingPayload, labelChange } from '../src/canvas-drawings.ts'
import { CanvasHistory } from '../src/canvas-history.ts'
import { resize } from '../src/canvas-transform.ts'

const shape = (id, version, extra) => ({ id, version, kind: 'rectangle', x: 0, y: 0, width: 184, height: 112,
  label: 'API', style: defaultStyle, zIndex: 0, ...extra })

test('drawing boxes use defaults, follow any drag direction and constrain squares', () => {
  assert.deepEqual(drawingBox('rectangle', { x: 10, y: 20 }), { width: 184, height: 112, x: 10, y: 20 })
  assert.deepEqual(drawingBox('ellipse', { x: 100, y: 100 }, { x: 0, y: 40 }), { width: 100, height: 60, x: 50, y: 70 })
  assert.deepEqual(drawingBox('rectangle', { x: 0, y: 0 }, { x: -80, y: 50 }, true), { width: 80, height: 80, x: -40, y: 40 })
  assert.deepEqual(drawingBox('text', { x: 0, y: 0 }, { x: 5, y: 5 }), { width: 32, height: 32, x: 16, y: 16 })
})

test('drawings can shrink below the document card minimum', () => {
  const [small] = resize([{ layout: shape('a', 'a0'), size: { width: 184, height: 112 }, drawing: true }], 'se', -500, -500, false)
  assert.deepEqual([small.width, small.height], [32, 32])
})

test('payloads distinguish creation, updates and deletion', () => {
  const a = shape('a', 'a0')
  assert.equal(drawingPayload([], [a])[0].version, null)
  assert.deepEqual(drawingPayload([a], [{ ...a, version: 'ignored', x: 5 }]).map(r => [r.version, r.drawing.x, 'id' in r.drawing]), [['a0', 5, false]])
  assert.deepEqual(drawingPayload([a], []), [{ id: 'a', version: 'a0', drawing: null }])
})

test('a label edit keeps a teammate’s newer position, size and color', () => {
  const style = { ...defaultStyle, color: 'green' }
  const latest = shape('a', 'a1', { x: 40, height: 200, style })
  const { before, after } = labelChange(shape('a', 'a0'), latest, 'Payment API', 112)
  assert.equal(before[0].version, 'a1')
  assert.deepEqual([after.label, after.x, after.y, after.height, after.style], ['Payment API', 40, 0, 200, style])
  assert.deepEqual(labelChange(shape('a', 'a0'), shape('a', 'a0'), 'Long', 132).after.y, 10)
})

test('conflicting text and removed drawings wait for a decision', () => {
  const opened = shape('a', 'a0'), renamed = shape('a', 'a1', { label: 'Theirs' })
  assert.equal(labelChange(opened, renamed, 'Mine', 112), 'changed')
  assert.equal(labelChange(opened, renamed, 'Theirs', 112).after.label, 'Theirs')
  assert.equal(labelChange(opened, renamed, 'Mine', 112, true).before[0].version, 'a1')
  assert.equal(labelChange(opened, undefined, 'Mine', 112), 'removed')
  assert.deepEqual(labelChange(opened, undefined, 'Mine', 112, true).before, [])
  assert.deepEqual(labelChange(shape('b', ''), undefined, 'New', 112).before, [])
})

test('undo removes a new drawing and redo restores it with a fresh version', () => {
  const h = new CanvasHistory()
  h.commit({ kind: 'drawing', before: [], after: [shape('a', '')] }, { versions: [{ id: 'a', version: 'a1' }] })
  assert.deepEqual(drawingPayload(h.undo[0].before, h.undo[0].after), [{ id: 'a', version: 'a1', drawing: null }])
  h.commit(h.undo.at(-1), { versions: [] }, 'undo')
  h.commit(h.redo.at(-1), { versions: [{ id: 'a', version: 'a2' }] }, 'redo')
  assert.equal(h.undo[0].before[0].version, 'a2')
})
