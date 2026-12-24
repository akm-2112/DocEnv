import assert from 'node:assert/strict'
import test from 'node:test'
import { arrowPoints, attachedLines, connectionPayload, defaultArrow, endAt, headPath, isCovered, linePath, middleOf,
  sameEnds, shiftLine } from '../src/canvas-arrows.ts'

const box = (id, x, y, width = 100, height = 60, ellipse = false) => ({ id, point: { x, y }, size: { width, height }, ellipse })
const line = (id, first, second) => ({ ...defaultArrow, id, version: id + '0', first, second })
const a = box('a', 0, 0), b = box('b', 300, 0)

test('straight arrows stop just outside rectangle and ellipse borders', () => {
  assert.deepEqual(arrowPoints(a, b, 'straight'), [{ x: 56, y: 0 }, { x: 244, y: 0 }])
  const [start] = arrowPoints(box('e', 0, 0, 100, 100, true), { point: { x: 300, y: 400 } }, 'straight')
  assert.ok(Math.abs(Math.hypot(start.x, start.y) - 56) < 1e-9)
  assert.deepEqual(arrowPoints({ point: { x: 0, y: 0 } }, { point: { x: 9, y: 0 } }, 'straight'), [{ x: 0, y: 0 }, { x: 9, y: 0 }])
})

test('elbows turn halfway between the most open sides', () => {
  assert.deepEqual(arrowPoints(a, box('b', 300, 100), 'elbow'), [{ x: 56, y: 0 }, { x: 150, y: 0 }, { x: 150, y: 100 }, { x: 244, y: 100 }])
  assert.deepEqual(arrowPoints(a, box('b', 20, -300), 'elbow').map(p => p.x), [0, 0, 20, 20])
  assert.equal(arrowPoints(a, b, 'elbow').length, 2)
  assert.match(linePath(arrowPoints(a, box('b', 300, 100), 'elbow')), /^M56 0L138 0Q150 0 150 12L150 88Q/)
})

test('overlapping and identical positions never produce invalid paths', () => {
  for (const route of ['straight', 'elbow']) {
    for (const other of [box('b', 0, 0), box('b', 20, 10), box('b', 101, 0)]) {
      const points = arrowPoints(a, other, route)
      assert.doesNotMatch(linePath(points) + headPath(points, 'both', 4), /NaN|Infinity/)
      assert.ok(Object.values(middleOf(points)).every(Number.isFinite))
    }
  }
})

test('heads follow the chosen direction', () => {
  const points = arrowPoints(a, b, 'straight')
  const tips = direction => [...headPath(points, direction, 2).matchAll(/L(\S+) 0L/g)].map(m => +m[1])
  assert.deepEqual(['none', 'forward', 'reverse', 'both'].map(tips), [[], [244], [56], [244, 56]])
  assert.deepEqual(middleOf(points), { x: 150, y: 0 })
})

test('ends attach to the top object, reach nearby borders and can stay free', () => {
  const free = { x: 900, y: 900 }
  const top = box('top', 20, 0)
  assert.deepEqual(endAt({ x: 10, y: 0 }, [a, top], free, 5), { id: 'top' })
  assert.deepEqual(endAt({ x: 304, y: 34 }, [a, b], free, 5), { id: 'b' })
  assert.deepEqual(endAt({ x: 304.4, y: 38 }, [a, b], free, 5), { x: 304, y: 38 })
  assert.deepEqual(endAt({ x: 300, y: 0 }, [a, b], free, 5, true), { x: 300, y: 0 })
  assert.deepEqual(endAt({ x: 49, y: 29 }, [box('e', 0, 0, 100, 60, true)], free, 0), { x: 49, y: 29 })
})

test('an object surrounding the other end does not capture an arrow', () => {
  const around = box('around', 0, 0, 900, 900)
  assert.deepEqual(endAt({ x: 200, y: 200 }, [around, a], { x: 0, y: 100 }, 5), { x: 200, y: 200 })
  assert.deepEqual(endAt({ x: 200, y: 200 }, [around, a], { id: 'a' }, 5), { x: 200, y: 200 })
  assert.deepEqual(endAt({ x: 5, y: 5 }, [a], { id: 'a' }, 5), { x: 5, y: 5 })
  assert.equal(isCovered([{ x: 0, y: 0 }, { x: 9, y: 9 }], [{ kind: 'rectangle', x: 0, y: 0, width: 90, height: 90 }]), true)
})

test('pairs match either way, and removal finds every attached arrow', () => {
  const lines = [line('l', { id: 'a' }, { id: 'b' }), line('m', { id: 'b' }, { x: 1, y: 1 })]
  assert.equal(sameEnds(lines, { id: 'b' }, { id: 'a' }).id, 'l')
  assert.equal(sameEnds(lines, { id: 'b' }, { id: 'a' }, 'l'), undefined)
  assert.equal(sameEnds(lines, { id: 'b' }, { x: 1, y: 1 }), undefined)
  assert.deepEqual(attachedLines(lines, new Set(['b'])).map(l => l.id), ['l', 'm'])
  assert.deepEqual(attachedLines(lines, new Set(['a'])).map(l => l.id), ['l'])
})

test('moving a line keeps attached ends, and payloads carry original versions', () => {
  const before = line('l', { id: 'a' }, { x: 999999, y: 5 })
  const after = shiftLine(before, 10, -5)
  assert.deepEqual([after.first, after.second], [{ id: 'a' }, { x: 1000000, y: 0 }])
  assert.deepEqual(connectionPayload([before], [{ ...after, version: 'x' }]).map(r => [r.version, 'id' in r.connection]), [['l0', false]])
  assert.deepEqual(connectionPayload([before], []), [{ id: 'l', version: 'l0', connection: null }])
  assert.equal(connectionPayload([], [before])[0].version, null)
})
