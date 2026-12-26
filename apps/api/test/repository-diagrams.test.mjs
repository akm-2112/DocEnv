import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import test from 'node:test'
import { initProseMirrorDoc, relativePositionToAbsolutePosition } from '@tiptap/y-tiptap'
import * as Y from 'yjs'
import { documentSchema, initialDocumentState } from '../dist/document-content.js'
import { repositoryMarkdown } from '../dist/repository-markdown.js'
import { fixture } from './fixture.mjs'

function visuals(state) {
  const y = new Y.Doc()
  try {
    const body = y.getXmlFragment('body')
    Y.applyUpdate(y, Buffer.from(state, 'base64'))
    const { doc, mapping } = initProseMirrorDoc(body, documentSchema)
    const position = str => relativePositionToAbsolutePosition(y, body,
      Y.decodeRelativePosition(Buffer.from(str, 'base64')), mapping)
    const links = [...y.getMap('diagramLinks').values()]
    return [...y.getMap('diagrams')].sort((a, b) => a[1].sourceOrder - b[1].sourceOrder)
      .map(([id, { source }]) => {
        const link = links.find(l => l.diagramId === id)
        return [source, link && doc.textBetween(position(link.from), position(link.to))]
      })
  } finally { y.destroy() }
}

const fence = source => '~~~mermaid\n' + source + '\n~~~'
const chart = 'graph LR\nA --> B'

test('only the immediately preceding paragraph anchors a repository diagram', () => {
  const text = ['# Heading', fence('first'), 'Read **this** [page](guide.md) 🌱.',
    fence(chart), fence('last'), '~~~js\nexample\n~~~'].join('\n\n')
  const saved = repositoryMarkdown('guide.md', text)
  assert.deepEqual(visuals(saved.state), [['first', undefined], [chart, 'Read this page 🌱.'], ['last', undefined]])
  assert.deepEqual(JSON.parse(saved.content).content.map(n => n.type), ['heading', 'paragraph', 'codeBlock'])
  assert.deepEqual(visuals(repositoryMarkdown('guide.md', fence(chart)).state), [[chart, undefined]])
  for (const bad of [fence('  '), fence('x'.repeat(16001)), (fence(chart) + '\n\n').repeat(51)]) {
    assert.equal(repositoryMarkdown('guide.md', bad), undefined)
  }
})

test('legacy fences refresh once and sync replaces links and diagrams atomically',
  { skip: !process.env.TEST_DATABASE_URL }, async t => {
    const { db, send, editor, viewer, project, root, restart } = await fixture(t)
    const token = 'Bearer ' + (await send(editor, 'POST', '/personal-access-tokens',
      { name: 'Sync', projects: [{ projectId: project.id, scope: 'none', publish: true }] }, 201)).secret
    const url = root + '/repositories/' + randomUUID() + '/sources'
    const path = 'docs/diagram.md'
    const put = (markdown, expected, status = 200) => send('', 'PUT', url,
      { path, markdown, expected, state: 'synced', workingTree: false }, status, token)
    const source = async () => (await send('', 'GET', url, undefined, 200, token)).sources[0]
    const markdown = 'Original\n\n' + fence(chart)
    const { documentId } = await put(markdown, null)
    const live = async cookie => visuals((await send(cookie, 'GET', root + '/documents/' + documentId + '/collaboration')).state)
    const legacy = JSON.parse(repositoryMarkdown(path, markdown.replace('mermaid', 'text')).content)
    legacy.content[1].attrs.language = 'mermaid'
    await db.query('UPDATE documents SET content = $2, collaboration_state = $3 WHERE id = $1',
      [documentId, legacy, initialDocumentState(legacy)])
    const { refresh, ...expected } = await source()
    assert.equal(refresh, true)
    assert.ok((await put(markdown, expected)).revisionId)
    assert.deepEqual(await source(), expected)
    assert.equal((await put(markdown, expected)).revisionId, undefined)
    await restart()
    for (const client of [editor, viewer]) assert.deepEqual(await live(client), [[chart, 'Original']])
    await put(fence(''), expected, 422)
    assert.deepEqual(await live(viewer), [[chart, 'Original']])
    await put('Updated\n\n' + fence(chart), expected)
    assert.deepEqual(await live(viewer), [[chart, 'Updated']])
    await put('No diagrams', await source())
    assert.deepEqual(await live(editor), [])
    assert.equal((await db.query("SELECT id FROM document_revisions WHERE source = 'sync'")).rowCount, 4)
  })
