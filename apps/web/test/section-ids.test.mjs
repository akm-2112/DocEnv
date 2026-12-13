import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { getSchema } from '@tiptap/core'
import { EditorState, TextSelection } from '@tiptap/pm/state'
import StarterKit from '@tiptap/starter-kit'
import { SectionIds } from '../src/section-ids.ts'

const schema = getSchema([StarterKit, SectionIds])
const heading = id => schema.node('heading', { level: 2, sectionId: id }, schema.text('Response'))
function stateWith(...blocks) {
  return EditorState.create({ doc: schema.node('doc', null, blocks), plugins: SectionIds.config.addProseMirrorPlugins() })
}

test('a paste above the source assigns the copy a new ID', () => {
  const id = randomUUID()
  const state = stateWith(heading(id))
  const after = state.apply(state.tr.insert(0, heading(id)))
  assert.equal(after.doc.lastChild.attrs.sectionId, id)
  assert.ok(after.doc.firstChild.attrs.sectionId)
  assert.notEqual(after.doc.firstChild.attrs.sectionId, id)
})

test('cutting an entire section releases its ID for the moved blocks', () => {
  const id = randomUUID()
  const state = stateWith(heading(id), schema.node('paragraph', null, schema.text('Body')))
  const selected = state.apply(state.tr.setSelection(TextSelection.create(state.doc, 1, state.doc.content.size - 1)))
  const cut = selected.apply(selected.tr.deleteSelection().setMeta('uiEvent', 'cut'))
  assert.equal(cut.doc.firstChild.type.name, 'paragraph')
  const moved = cut.apply(cut.tr.insert(cut.doc.content.size, state.doc.content))
  assert.equal(moved.doc.child(1).attrs.sectionId, id)
})

test('new headings and splits get distinct IDs and typing keeps them', () => {
  const state = stateWith(schema.node('paragraph'))
  const imported = state.apply(state.tr.insert(0, heading(null)))
  const id = imported.doc.firstChild.attrs.sectionId
  assert.ok(id)
  const split = imported.apply(imported.tr.split(4))
  assert.equal(split.doc.firstChild.attrs.sectionId, id)
  assert.notEqual(split.doc.child(1).attrs.sectionId, id)
  const renamed = split.apply(split.tr.insertText('New ', 1))
  assert.equal(renamed.doc.firstChild.attrs.sectionId, id)
})
