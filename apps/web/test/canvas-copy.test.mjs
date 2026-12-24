import assert from 'node:assert/strict'
import test from 'node:test'
import { copyBounds, copyOf, isEmpty, pasteOf } from '../src/canvas-copy.ts'
import { carryEnds } from '../src/canvas-frames.ts'

const shape = (id, x, zIndex, frameId = null, kind = 'rectangle', width = 100) => ({ id, version: id + '0', kind, x, y: 0, width, height: 80, label: id, style: {}, zIndex, frameId })
const line = (id, first, second) => ({ id, version: id + '0', first, second, direction: 'forward', route: 'straight', label: null, style: {} })
const drawings = [shape('f', 0, 1, null, 'frame', 600), shape('b', 100, 9, 'f'), shape('a', -100, 5, 'f'), shape('out', 900, 7)]
const lines = [line('inner', { id: 'a' }, { id: 'b' }), line('leaves', { id: 'a' }, { id: 'out' }), line('loose', { x: 0, y: 0 }, { id: 'b' }), line('away', { x: 900, y: 300 }, { x: 990, y: 300 })]
const ids = list => list.map(item => item.id)

test('copying a frame takes its drawings and the arrows within', () => {
  const copy = copyOf(drawings, lines, new Set(['f']))
  assert.deepEqual([ids(copy.drawings), ids(copy.lines)], [['f', 'b', 'a'], ['inner', 'loose']])
  assert.deepEqual(copyBounds(copy), { left: -300, right: 300, top: -40, bottom: 40 })
  assert.deepEqual(ids(copyOf(drawings, lines, new Set(['a', 'out'])).lines), ['leaves'])
})

test('a free arrow copies alone and an attached one does not', () => {
  assert.deepEqual(ids(copyOf(drawings, lines, new Set(), 'away').lines), ['away'])
  assert.ok(isEmpty(copyOf(drawings, lines, new Set(), 'inner')))
  assert.ok(isEmpty(copyOf(drawings, lines, new Set(['a-document']))))
})

test('pasting gives new identities, keeps order and membership, and joins the frame below', () => {
  let n = 0
  const options = { newId: () => 'n' + n++, layers: { frames: 50, objects: 100 }, frameAt: () => 'under' }
  const next = pasteOf(copyOf(drawings, lines, new Set(['f'])), { x: 24, y: 24.4 }, options)
  const by = label => next.drawings.find(item => item.label === label)
  assert.deepEqual([by('f').zIndex, by('a').zIndex, by('b').zIndex], [50, 100, 1124])
  assert.deepEqual([by('f').frameId, by('a').frameId, by('b').frameId], [null, by('f').id, by('f').id])
  assert.deepEqual([by('a').x, by('a').y, by('a').version], [-76, 24, ''])
  assert.deepEqual(next.lines.map(l => [l.first, l.second]), [[{ id: by('a').id }, { id: by('b').id }], [{ x: 24, y: 24 }, { id: by('b').id }]])
  assert.equal(new Set([...ids(next.drawings), ...ids(next.lines)]).size, 5)
  assert.equal(pasteOf(copyOf(drawings, lines, new Set(['a'])), { x: 0, y: 0 }, options).drawings[0].frameId, 'under')
})

test('moving a frame carries free ends inside it, and resizing does not', () => {
  const items = drawings.map(({ kind, ...layout }) => ({ layout, size: layout, drawing: true, frame: kind === 'frame' }))
  const frame = items[0].layout
  const ends = after => carryEnds(items, after, lines).map(l => [l.id, l.first, l.second])
  assert.deepEqual(ends([{ ...frame, x: 50, y: 10 }]), [['loose', { x: 50, y: 10 }, { id: 'b' }]])
  assert.deepEqual(ends([{ ...frame, x: 50, width: 700 }]), [])
  assert.deepEqual(ends([{ ...items[1].layout, x: 50 }]), [])
})
