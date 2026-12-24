import assert from 'node:assert/strict'
import test from 'node:test'
import { CanvasHistory, lineChange } from '../src/canvas-history.ts'
import { boundsOf, intersecting, resize, translate } from '../src/canvas-transform.ts'

const card = (id, version, x = 0) => ({ id, version, x, y: 0, width: null, height: null })
const items = [card('a', 'a0'), card('b', 'b0', 300)].map(layout => ({ layout, size: { width: 200, height: 100 } }))
const move = (before, x) => ({ kind: 'layout', before, after: before.map(c => ({ ...c, x: c.x + x })) })
const saved = (...tokens) => ({ versions: tokens.map(version => ({ id: version[0], version })) })

test('marquee, constrained drag and boundary clamping preserve group spacing', () => {
  assert.deepEqual(boundsOf(items), { x: -100, y: -50, width: 500, height: 100 })
  assert.deepEqual(intersecting(items, { x: 250, y: 10 }, { x: 0, y: -30 }), ['a', 'b'])
  assert.deepEqual(intersecting(items, { x: 110, y: 0 }, { x: 190, y: 30 }), [])
  assert.deepEqual(translate(items, 1e6, 30, true).map(c => [c.x,c.y]), [[999700,0],[1000000,0]])
})

test('resizing anchors the opposite corner and respects size limits', () => {
  const result = resize(items, 'se', 250, 10, true)
  assert.deepEqual(result.map(c => [c.x,c.y,c.width,c.height]), [[50,25,300,150],[500,25,300,150]])
  const [small] = resize(items.slice(0, 1), 'nw', 200, 100, false)
  assert.deepEqual([small.x,small.y,small.width,small.height], [20,11,160,78])
})

test('group undo and redo track local versions across overlapping actions', () => {
  const h = new CanvasHistory()
  h.commit(move(items.map(i => i.layout), 10), saved('a1','b1'))
  h.commit(move([card('b','b1',310)], 2), saved('b2'))
  h.commit(h.undo.at(-1), saved('b3'), 'undo')
  assert.deepEqual(h.undo[0].before.map(c => c.version), ['a1','b3'])
  h.commit(h.undo.at(-1), saved('a2','b4'), 'undo')
  h.commit(h.redo.at(-1), saved('a3','b5'), 'redo')
  assert.equal(h.redo[0].before[0].version, 'b5')
  h.commit(move([card('b','b5')], 7), saved('b6'))
  assert.equal(h.redo.length, 0)
})

test('a teammate edit between two local moves stays a conflict after undo', () => {
  const h = new CanvasHistory()
  h.commit(move([card('a','a0')], 2), saved('a1'))
  h.commit(move([card('a','remote')], 2), saved('a3'))
  h.commit(h.undo.at(-1), saved('a4'), 'undo')
  assert.equal(h.undo[0].before[0].version, 'a1')
})

test('undoing a removal restores the drawing with its arrows and guards earlier steps', () => {
  const h = new CanvasHistory()
  const line = (version, label = null) => ({ id: 'l', version, first: { id: 'a' }, second: { x: 1, y: 2 }, label })
  const shape = version => ({ ...card('a', version), kind: 'rectangle' })
  h.commit(lineChange([], [line('')]), saved('l0'))
  h.commit(lineChange([line('l0')], [line('l0', 'owns')]), saved('l1'))
  h.commit({ kind: 'drawing', before: [shape('a0')], after: [], lines: { before: [line('l1', 'owns')], after: [] } }, saved())
  const restore = h.undo.at(-1)
  assert.deepEqual([restore.after[0].id, restore.lines.after[0].label], ['a', 'owns'])
  h.commit(restore, saved('a2', 'l2'), 'undo')
  assert.equal(h.undo.at(-1).lines.before[0].version, 'l2')
  assert.equal(h.redo[0].lines.before[0].version, 'l2')
  assert.throws(() => h.commit(lineChange([line('l2')], [line('l2', 'x')]), saved()), /Incomplete/)
  for (let i = 0; i < 105; i++) h.commit(move([card('a','a'+i)], 1), saved('a'+(i+1)))
  assert.equal(h.undo.length, 100)
})
