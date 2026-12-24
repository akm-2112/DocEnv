import assert from 'node:assert/strict'
import test from 'node:test'
import { guidesFor, snapPoint, snapRect } from '../src/canvas-snap.ts'
import { CanvasHistory, layoutPayload } from '../src/canvas-history.ts'
import { fitCards, maxScale, minScale, viewBetween, zoomCanvasView } from '../src/canvas-view.ts'

const rect = (left, top, width = 100, height = 60) => ({ left, top, right: left + width, bottom: top + height })
const near = { targets: [rect(0, 0)], reach: 6, grid: false }

test('edges and centers snap to the nearest line within reach', () => {
  assert.deepEqual(snapRect(rect(4, 200), near), { x: -4, y: 0 })
  assert.deepEqual(snapRect(rect(7, 200), near), { x: 0, y: 0 })
  // A narrower box lines up by its center.
  assert.deepEqual(snapRect(rect(28, 64, 40, 20), near), { x: 2, y: -4 })
  assert.deepEqual(snapPoint({ x: 97, y: 33 }, near), { x: 100, y: 30 })
  assert.deepEqual(snapRect(rect(4, 200), { ...near, targets: [] }), { x: 0, y: 0 })
})

test('the grid applies only where no object is close', () => {
  assert.deepEqual(snapRect(rect(4, 201), { ...near, grid: true }), { x: -4, y: 7 })
  assert.deepEqual(snapPoint({ x: 503, y: -9 }, { ...near, grid: true }), { x: 496, y: -16 })
})

test('guides cover every aligned object and merge on one line', () => {
  const guides = guidesFor(rect(0, 200), [rect(0, 0), rect(0, 400), rect(333, 90)])
  assert.deepEqual(guides.filter(g => g.at === 0), [{ axis: 'x', at: 0, from: 0, to: 460 }])
  assert.equal(guides.length, 3)
  assert.deepEqual(guidesFor(rect(0, 200), [rect(0, 0)], { x: [100], y: [260] }).map(g => g.at), [100])
})

test('zoom reaches 10 to 400 percent and animation ends exactly on target', () => {
  const start = { x: 0, y: 0, scale: 1 }
  assert.deepEqual([minScale, maxScale], [0.1, 4])
  assert.equal(zoomCanvasView(start, 0.001, start).scale, 0.1)
  assert.equal(zoomCanvasView(start, 99, start).scale, 4)
  const target = fitCards([{ point: { x: 4000, y: 0 }, size: { width: 9000, height: 100 } }], { width: 1000, height: 800 })
  assert.equal(viewBetween(start, target, 1), target)
  assert.deepEqual(viewBetween(start, target, 0), start)
  const middle = viewBetween({ x: -100, y: 0, scale: 1 }, { x: -600, y: 0, scale: 4 }, 0.5)
  assert.deepEqual([middle.scale, -middle.x / middle.scale], [2, 125])
})

test('undoing a reorder restores the layer with current versions', () => {
  const at = zIndex => ({ id: 'a', version: 'a0', x: 0, y: 0, width: null, height: null, frameId: null, zIndex })
  const h = new CanvasHistory()
  h.commit({ kind: 'layout', before: [at(1024)], after: [at(4096)] }, { versions: [{ id: 'a', version: 'a1' }] })
  const undo = h.undo[0]
  assert.deepEqual(layoutPayload(undo.before, undo.after).map(o => [o.version, o.zIndex]), [['a1', 1024]])
})
