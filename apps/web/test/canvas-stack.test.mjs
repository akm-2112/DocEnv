import assert from 'node:assert/strict'
import test from 'node:test'
import { arrange, byLayer, newLayer } from '../src/canvas-stack.ts'

const at = (id, zIndex, left = 0, size = 100) => ({ id, zIndex, rect: { left, top: 0, right: left + size, bottom: size } })
const layers = [at('a', 1024), at('b', 2048), at('far', 3072, 900), at('c', 4096)]
const after = (step, ...ids) => {
  const next = new Map(arrange(layers, new Set(ids), step).map(o => [o.id, o.zIndex]))
  return layers.map(o => ({ ...o, zIndex: next.get(o.id) ?? o.zIndex })).sort(byLayer).map(o => o.id).join(' ')
}

test('front and back keep the order inside a selection', () => {
  assert.equal(after('front', 'a', 'b'), 'far c a b')
  assert.equal(after('back', 'b', 'c'), 'b c a far')
  assert.deepEqual(arrange(layers, new Set(['c']), 'front'), [])
  assert.deepEqual(arrange(layers, new Set(['a', 'b', 'far', 'c']), 'back'), [])
})

test('one step passes the next overlapping object and changes only the selection', () => {
  assert.equal(after('forward', 'b'), 'a far c b')
  assert.equal(after('backward', 'c'), 'a c b far')
  assert.equal(arrange(layers, new Set(['c']), 'backward').length, 1)
  assert.deepEqual(arrange(layers, new Set(['far']), 'forward'), [])
})

test('tied or crowded layers are spaced out again', () => {
  const tied = [at('a', 5), at('b', 5), at('c', 6)]
  const moved = arrange(tied, new Set(['a']), 'forward')
  const order = tied.map(o => moved.find(m => m.id === o.id) ?? o).sort(byLayer)
  assert.deepEqual(order.map(o => o.id), ['b', 'a', 'c'])
  assert.equal(new Set(order.map(o => o.zIndex)).size, 3)
})

test('new objects go on top, but a filled shape starts behind what it surrounds', () => {
  assert.equal(newLayer([]), 0)
  assert.equal(newLayer(layers), 5120)
  assert.equal(newLayer(layers, at('', 0, 890, 200).rect), 2560)
  // Partly covering an object is not surrounding it.
  assert.equal(newLayer(layers, { left: -9, top: 5, right: 2000, bottom: 2000 }), 5120)
  assert.ok(newLayer(layers, { left: -9, top: -9, right: 2000, bottom: 2000 }) < 1024)
})
