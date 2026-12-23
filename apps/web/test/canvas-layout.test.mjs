import assert from 'node:assert/strict'
import test from 'node:test'
import { cardPosition, connectionBetween, objectEdgeToward } from '../src/canvas-layout.ts'

test('legacy fallback centers match the migration and keep explicit zeroes', () => {
  assert.deepEqual([0, 1, 2, 3].map(i => cardPosition({}, i)),
    [{ x: 0, y: 0 }, { x: 270, y: 0 }, { x: -270, y: 0 }, { x: 0, y: 142 }])
  assert.deepEqual(cardPosition({ x: 0, y: -5 }, 3), { x: 0, y: -5 })
  assert.deepEqual(connectionBetween('b', 'a'), { firstId: 'a', secondId: 'b' })
})

test('rectangles and ellipses attach at the boundary along a center ray', () => {
  const bounds = { point: { x: 10, y: -30 }, size: { width: 100, height: 50 } }
  const target = { x: -90, y: 20 }
  assert.deepEqual(objectEdgeToward(bounds, target), { x: -40, y: -5 })
  const point = objectEdgeToward(bounds, target, true)
  assert.ok(Math.abs(point.x - (10 - 50 / Math.SQRT2)) < 1e-8)
  assert.ok(Math.abs(point.y - (-30 + 25 / Math.SQRT2)) < 1e-8)
  assert.deepEqual(objectEdgeToward(bounds, bounds.point, true), bounds.point)
})
