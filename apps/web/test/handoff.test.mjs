import assert from 'node:assert/strict'
import test from 'node:test'
import { Schema } from '@tiptap/pm/model'
import { TextSelection } from '@tiptap/pm/state'
import { handoff, selectedText } from '../src/handoff.ts'

test('a caret uses its paragraph and an explicit range stays exact', () => {
  const schema = new Schema({ nodes: {
    doc: { content: 'paragraph*' }, paragraph: { content: 'text*' }, text: {},
  } })
  const doc = schema.node('doc', null, ['Two words', 'Next'].map(s => schema.node('paragraph', null, schema.text(s))))
  const select = (from, to) => selectedText({ state: { doc, selection: TextSelection.create(doc, from, to) } })
  assert.deepEqual(select(4), { text: 'Two words', from: 1, to: 10 })
  assert.equal(select(5, 10).text, 'words')
  assert.equal(select(5, 16).text, 'words\nNext')
})

test('Codex receives only the task and versioned reference, with a separate local path', () => {
  const args = { projectId: 'p', documentId: 'd', from: 2, to: 12, liveVersion: '42' }
  const task = 'Explain #1 & 2 + မြန်မာ'
  const server = 'https://docs.example'
  const draft = handoff(server, { ...args, text: 'private passage' }, task, '/tmp/A & B')
  const link = new URL(draft.link)
  assert.equal(link.protocol, 'codex:')
  assert.equal(link.searchParams.get('path'), '/tmp/A & B')
  assert.equal(link.searchParams.get('prompt'), draft.prompt)
  assert.deepEqual(JSON.parse(draft.prompt.split('\n')[1]), { server, ...args })
  assert(draft.prompt.endsWith(task))
  assert(!draft.prompt.includes('private passage'))
  assert(!draft.prompt.includes('/tmp/'))
})
