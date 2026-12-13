import assert from 'node:assert/strict'
import test from 'node:test'
import { Schema } from '@tiptap/pm/model'
import { Doc } from 'yjs'
import { inlineChanges, pairs } from '../src/revision-diff.ts'
import { compareVisuals } from '../src/revision-visuals.ts'

const schema = new Schema({
  nodes: { doc: { content: 'paragraph*' }, paragraph: { content: 'text*' }, text: {} },
  marks: { strong: {}, link: { attrs: { href: {} } } },
})
const paragraph = (value, marks = []) => schema.node('paragraph', null, value ? schema.text(value, marks) : [])
const doc = (...items) => schema.node('doc', null, items.map(value => paragraph(value)))

test('aligns unchanged paragraphs after insertions and removals', () => {
  const left = doc('one', 'two', 'three')
  const right = doc('zero', 'one', 'three')
  assert.deepEqual([...pairs(left, right)].map(([a, b]) => [a?.textContent, b?.textContent]),
    [[undefined, 'zero'], ['one', 'one'], ['two', undefined], ['three', 'three']])
})

test('shows changes in the direction of the current document', () => {
  const before = paragraph('The red fox jumps')
  const after = paragraph('The blue fox jumps')
  const changes = inlineChanges(before, after)
  assert.deepEqual(changes.map(r => [before.textBetween(r.fromA, r.toA), after.textBetween(r.fromB, r.toB)]), [['red', 'blue']])
  assert.equal(inlineChanges(before, before).length, 0)
  assert.equal(inlineChanges(paragraph(''), after)[0].toB, after.content.size)
  assert.equal(inlineChanges(before, paragraph(''))[0].toA, before.content.size)
})

test('detects formatting and URL changes even when words match', () => {
  const bold = paragraph('value', [schema.mark('strong')])
  assert.equal(inlineChanges(paragraph('value'), bold).length, 1)
  const link = href => paragraph('link', [schema.mark('link', { href })])
  assert.equal(inlineChanges(link('/old'), link('/new')).length, 1)
})

test('does not divide emoji or combining character sequences', () => {
  for (const [old, next] of [['🙂', '😎'], ['á', 'à']]) {
    const [change] = inlineChanges(paragraph(old), paragraph(next))
    assert.equal(change.fromA, 0)
    assert.equal(change.toB, next.length)
  }
})

test('distinguishes passage changes, visual changes, additions and deletions', () => {
  const before = new Doc(), after = new Doc()
  const mermaid = { title: 'Flow', source: 'graph LR\n A-->B' }
  for (const state of [before, after]) {
    state.getMap('diagrams').set('linked', mermaid)
    state.getMap('diagrams').set('stable', mermaid)
    state.getMap('diagrams').set('drawing', { type: 'excalidraw', title: 'Draft', scene: state.guid })
  }
  before.getMap('diagrams').set('gone', mermaid)
  after.getMap('diagrams').set('new', mermaid)
  after.getMap('diagramLinks').set('key', { diagramId: 'linked', from: 'a', to: 'b' })
  assert.deepEqual(compareVisuals(before, after).map(v => [v.id, v.status, v.linksChanged]), [
    ['linked', null, true], ['stable', null, false], ['drawing', 'Modified', false],
    ['gone', 'Removed', false], ['new', 'Added', false],
  ])
  before.destroy()
  after.destroy()
})
