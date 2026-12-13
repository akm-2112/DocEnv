import assert from 'node:assert/strict'
import test from 'node:test'
import { timeline } from '../src/revision-timeline.ts'

const today = new Date(2026, 11, 13, 15)
function entry(id, hour, source = 'automatic', day = 13) {
  return { id, source, createdAt: new Date(2026, 11, day, hour).toISOString() }
}

test('groups only consecutive edits within a local hour and date', () => {
  const rows = [entry(5, 14), entry(4, 14), entry(3, 13), entry(2, 13, 'automatic', 12)]
  const days = timeline(rows, 'all', today)
  assert.equal(days.length, 2)
  assert.equal(days[0].date, 'Today')
  assert.deepEqual(days[0].runs, [rows.slice(0, 2), [rows[2]]])
  assert.deepEqual(days[1].runs, [[rows[3]]])
})

for (const source of ['manual', 'ai', 'sync', 'restore']) {
  test(source + ' stays separate and interrupts human edits even when hidden', () => {
    const rows = [entry(3, 14), entry(2, 14, source), entry(1, 14)]
    assert.deepEqual(timeline(rows, 'all', today)[0].runs, rows.map(row => [row]))
    assert.deepEqual(timeline(rows, 'automatic', today)[0].runs, [[rows[0]], [rows[2]]])
    assert.deepEqual(timeline(rows, source, today)[0].runs, [[rows[1]]])
    assert.deepEqual(timeline(rows.slice(0, 1), source, today), [])
  })
}
