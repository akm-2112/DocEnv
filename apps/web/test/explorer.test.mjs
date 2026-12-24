import assert from 'node:assert/strict'
import test from 'node:test'
import { exploreDocuments } from '../src/explorer.ts'

const doc = (id, title, frameId, day) => ({ id, title, frameId, createdAt: `2026-12-0${day}T00:00:00Z`, updatedAt: `2026-12-0${9 - day}T00:00:00Z` })
const documents = [doc('1', 'Guide 10', 'f', 1), doc('2', 'guide 2', 'f', 2), doc('3', 'Overview', null, 3), doc('4', 'Redis', 'gone', 4)]
const frames = [{ id: 'e', label: 'Empty' }, { id: 'f', label: 'Backend' }]
const list = options => {
  const result = exploreDocuments(documents, frames, { filter: '', sort: 'name', grouped: true, ...options })
  return [result.groups.map(g => [g.label, g.documents.map(d => d.id)]), result.documents.map(d => d.id)]
}

test('groups follow frames, hide empty ones and keep loose documents at the root', () => {
  assert.deepEqual(list(), [[['Backend', ['2', '1']]], ['3', '4']])
})
test('the flat list sorts by name, creation and last change', () => {
  assert.deepEqual(['name', 'name-desc', 'updated', 'created'].map(sort => list({ grouped: false, sort })[1].join('')), ['2134', '4312', '1234', '4321'])
})
test('filtering matches document and frame names', () => {
  assert.deepEqual(list({ filter: ' BACK ' }), [[['Backend', ['2', '1']]], []])
  assert.deepEqual(list({ filter: '10' }), [[['Backend', ['1']]], []])
  assert.deepEqual(list({ filter: 'redis', grouped: false })[1], ['4'])
})
