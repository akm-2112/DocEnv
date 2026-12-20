import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import test from 'node:test'
import * as Y from 'yjs'
import { initProseMirrorDoc, relativePositionToAbsolutePosition } from '@tiptap/y-tiptap'
import { documentSchema } from '../dist/document-content.js'
import { fixture } from './fixture.mjs'

function open(state) {
  const doc = new Y.Doc()
  Y.applyUpdate(doc, Buffer.from(state, 'base64'))
  return { doc, diagrams: doc.getMap('diagrams'), links: doc.getMap('diagramLinks'), body: doc.getXmlFragment('body') }
}

test('editors manage local visuals without changing Git content or losing links across sync',
  { skip: !process.env.TEST_DATABASE_URL }, async t => {
    const { db, editor, viewer, project, root, send, restart } = await fixture(t)
    const token = 'Bearer ' + (await send(editor, 'POST', '/personal-access-tokens',
      { name: 'Sync', projects: [{ projectId: project.id, scope: 'write' }] }, 201)).secret
    const url = root + '/repositories/' + randomUUID() + '/sources'
    async function publish(markdown) {
      const [expected = null] = (await send('', 'GET', url, undefined, 200, token)).sources
      return send('', 'PUT', url, { path: 'guide.md', expected, markdown, workingTree: false, state: 'synced' }, 200, token)
    }
    const { documentId } = await publish('# Test\n\nExact text\n\n~~~mermaid\ngraph LR\nA-->B\n~~~')
    const live = root + '/documents/' + documentId + '/collaboration'
    const read = () => send(viewer, 'GET', live)
    const original = await read()
    const imageId = randomUUID(), picture = randomUUID(), drawing = randomUUID(), connection = randomUUID()
    await db.query("INSERT INTO project_images VALUES ($1,$2,'image/png',$3,now())", [imageId, project.id, Buffer.from('test')])
    const image = { type: 'image', src: '/api' + root + '/images/' + imageId, title: 'Example' }
    const scene = JSON.stringify([{ id: 'box', type: 'rectangle', x: 0, y: 0, width: 50, height: 80 }])
    const sketch = { type: 'excalidraw', title: 'Drawing', scene }
    function delta(saved, edit) {
      const data = open(saved.state)
      const vector = Y.encodeStateVector(data.doc)
      edit(data)
      return { generation: saved.generation, visualsOnly: true,
        update: Buffer.from(Y.encodeStateAsUpdate(data.doc, vector)).toString('base64') }
    }
    const change = delta(original, ({ diagrams, links }) => {
      diagrams.set(picture, image)
      diagrams.set(drawing, sketch)
      links.set(connection, { ...[...links.values()][0], diagramId: drawing })
    })
    await send(viewer, 'POST', live, change, 403)
    for (const edit of [
      ({ body }) => body.delete(0, 1),
      ({ body }) => body.get(1).get(0).insert(0, 'Changed'),
      ({ diagrams }) => diagrams.clear(),
      ({ diagrams }) => diagrams.set(drawing, { title: 'Injected', source: 'graph TD' }),
      ({ links }) => links.clear(),
      ({ diagrams }) => diagrams.set(picture, { ...image, src: image.src.replace(imageId, randomUUID()) }),
      ({ diagrams }) => diagrams.set(picture, { ...image, src: image.src.replace(project.id, randomUUID()) }),
    ]) await send(editor, 'POST', live, delta(original, edit), 400)
    assert.equal((await read()).state, original.state)
    await send(editor, 'POST', live, change, 204)
    const moved = await publish('# New\n\nIntro\n\nExact text')
    await send(editor, 'POST', live, change, 409)
    await restart()
    const saved = await read()
    const { rows: [revision] } = await db.query('SELECT snapshot FROM document_revisions WHERE id=$1', [moved.revisionId])
    assert.equal(saved.state, revision.snapshot.toString('base64'))
    const { doc, diagrams, body, links } = open(saved.state)
    assert.equal(diagrams.size, 2)
    assert.deepEqual(diagrams.get(picture), image)
    assert.deepEqual(diagrams.get(drawing), sketch)
    assert.equal(links.size, 1)
    const { doc: pm, mapping } = initProseMirrorDoc(body, documentSchema)
    const pos = str => relativePositionToAbsolutePosition(doc, body, Y.decodeRelativePosition(Buffer.from(str, 'base64')), mapping)
    const link = links.get(connection)
    assert.equal(pm.textBetween(pos(link.from), pos(link.to)), 'Exact text')
    await publish('Exact text\n\nExact text')
    const ambiguous = open((await read()).state)
    assert.deepEqual(ambiguous.links.get(connection), { diagramId: drawing, needsRelinking: true })
    await publish('Removed')
    const final = await read()
    assert.equal(open(final.state).diagrams.size, 2)
    await send(editor, 'POST', live, delta(final, ({ diagrams, links }) => {
      diagrams.delete(picture)
      diagrams.set(drawing, { ...sketch, title: 'Renamed' })
      links.delete(connection)
    }), 204)
    assert.equal(open((await read()).state).diagrams.get(drawing).title, 'Renamed')
  })
