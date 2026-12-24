import assert from 'node:assert/strict'
import test from 'node:test'
import { contentsOf, dropInFrames, frameAround, frameAt, releaseOutside, withMembers } from '../src/canvas-frames.ts'
import { CanvasHistory, layoutPayload } from '../src/canvas-history.ts'
import { intersecting, resize, translate } from '../src/canvas-transform.ts'

const item = (id, x, y, { frameId = null, frame, width = 100, height = 60 } = {}) => ({
  layout: { id, version: id + '0', x, y, width, height, frameId }, size: { width, height }, drawing: frame, frame })
const f = item('f', 0, 0, { frame: true, width: 600, height: 400 }), g = item('g', 900, 0, { frame: true, width: 600, height: 400 })
const a = item('a', 100, 50, { frameId: 'f' }), b = item('b', 900, 700)
const items = [a, b, f, g]
const pick = layouts => layouts.map(l => [l.id, l.x, l.frameId])

test('dropping by center joins, changes and leaves frames, and the top frame wins', () => {
  const move = (target, dx, dy) => dropInFrames(items, translate([target], dx, dy))[0].frameId
  assert.equal(move(b, 0, -700), 'g')
  assert.equal(move(a, 800, 0), 'g')
  assert.equal(move(a, 199, 0), 'f')
  assert.equal(move(a, 201, 0), null)
  const over = item('over', 50, 0, { frame: true, width: 300, height: 300 })
  assert.equal(frameAt({ x: 60, y: 0 }, [f, over]), 'over')
})

test('a moved frame carries each member once and never captures what it lands on', () => {
  const moving = withMembers(items, new Set(['f', 'a']))
  assert.deepEqual(moving.map(i => i.layout.id), ['a', 'f'])
  assert.deepEqual(pick(dropInFrames(items, translate(moving, 900, 650))), [['a', 1000, 'f'], ['f', 900, null]])
  const over = dropInFrames(items, translate(withMembers(items, new Set(['f'])), 900, 0))
  assert.equal(over.find(l => l.id === 'f').frameId, null)
})

test('resizing releases members left outside and leaves unrelated objects alone', () => {
  const small = releaseOutside(items, resize([f], 'se', -300, 0, false))
  assert.deepEqual(pick(small), [['f', -150, null], ['a', 100, null]])
  assert.deepEqual(releaseOutside(items, resize([f], 'se', 900, 900, false)).map(l => l.id), ['f'])
  assert.equal(resize([f], 'se', 9000, 0, false)[0].width, 9600)
  assert.equal(resize([b], 'se', 9000, 0, false)[0].width, 4096)
})

test('new frames gather loose contents, and a box inside a frame selects only its contents', () => {
  assert.deepEqual(contentsOf(items, { x: 500, y: 400, width: 1200, height: 900 }).map(l => l.id), ['b'])
  assert.deepEqual(frameAround({ x: 10, y: 20, width: 101, height: 60 }), { x: 61, y: 50, width: 166, height: 124 })
  assert.deepEqual(intersecting(items, { x: -200, y: -100 }, { x: 250, y: 150 }), ['a'])
  assert.deepEqual(intersecting(items, { x: -301, y: -201 }, { x: 301, y: 201 }), ['a', 'f'])
})

test('undoing a frame removal restores the frame and its members together', () => {
  const h = new CanvasHistory()
  const free = { ...a.layout, frameId: null }
  h.commit({ kind: 'drawing', before: [f.layout], after: [], moves: { before: [a.layout], after: [free] } }, { versions: [{ id: 'a', version: 'a1' }] })
  const undo = h.undo[0]
  assert.deepEqual([undo.after[0].id, undo.moves.after[0].frameId], ['f', 'f'])
  assert.equal(layoutPayload(undo.moves.before, undo.moves.after)[0].version, 'a1')
  h.commit(undo, { versions: [{ id: 'f', version: 'f2' }, { id: 'a', version: 'a2' }] }, 'undo')
  assert.deepEqual([h.redo[0].before[0].version, h.redo[0].moves.before[0].version], ['f2', 'a2'])
})
