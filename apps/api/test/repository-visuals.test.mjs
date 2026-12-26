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
      { name: 'Sync', projects: [{ projectId: project.id, scope: 'none', publish: true }] }, 201)).secret
    const url = root + '/repositories/' + randomUUID() + '/sources'
    async function publish(markdown) {
      const [expected = null] = (await send('', 'GET', url, undefined, 200, token)).sources
      return send('', 'PUT', url, { path: 'guide.md', expected, markdown, workingTree: false, state: 'synced' }, 200, token)
    }
    const { documentId } = await publish('# Test\n\nExact text\n\n~~~mermaid\ngraph LR\nA-->B\n~~~')
    const live = root + '/documents/' + documentId + '/collaboration'
    const read = () => send(viewer, 'GET', live)
    const report = () => send(editor, 'GET', root + '/visual-links')
    await send(viewer, 'GET', root + '/visual-links', undefined, 403)
    await send('', 'GET', root + '/visual-links', undefined, 403, token)
    await send(editor, 'GET', '/projects/' + randomUUID() + '/visual-links', undefined, 404)
    assert.deepEqual(await report(), { checked: 1, documents: [] })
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
    const review = ambiguous.links.get(connection)
    assert.equal(review.diagramId, drawing)
    assert.equal(review.needsRelinking, true)
    assert.equal(review.original, 'Exact text')
    assert.equal(review.suggestions.length, 2)
    assert.deepEqual(await report(), { checked: 1, documents: [{
      id: documentId, title: 'guide', path: 'guide.md', links: [{
        linkId: connection, visual: sketch.title, type: 'excalidraw', excerpt: 'Exact text', suggestions: 2,
      }],
    }] })
    await publish('# Latest\n\nRemoved\n\n~~~mermaid\ngraph LR\nC-->D\n~~~')
    const final = await read()
    assert.equal(open(final.state).diagrams.size, 3)
    await send(editor, 'POST', live, delta(final, ({ diagrams, links }) => {
      diagrams.delete(picture)
      diagrams.set(drawing, { ...sketch, title: 'Renamed' })
      links.delete(connection)
    }), 204)
    assert.equal(open((await read()).state).diagrams.get(drawing).title, 'Renamed')
    assert.deepEqual((await report()).documents, [])

    await t.test('restore only the visuals, keep Git content and make the previous visuals recoverable', async () => {
      const before = await read()
      const restore = (id, version, status, cookie = editor, visualsOnly = true) => send(cookie, 'POST',
        root + '/documents/' + documentId + '/revisions/' + id + '/restore',
        { expectedLiveVersion: version, visualsOnly }, status)
      await restore(moved.revisionId, before.liveVersion, 403, viewer)
      await restore(moved.revisionId, before.liveVersion, 422, editor, false)
      await restore(moved.revisionId, final.liveVersion, 409)
      const other = randomUUID()
      await db.query('UPDATE project_images SET id=$1 WHERE id=$2', [other, imageId])
      await restore(moved.revisionId, before.liveVersion, 422)
      await db.query('UPDATE project_images SET id=$1 WHERE id=$2', [imageId, other])
      assert.deepEqual(await read(), before)

      const result = await restore(moved.revisionId, before.liveVersion, 201)
      assert.equal(result.revision.source, 'restore')
      assert.equal(result.revision.restoredFromId, moved.revisionId)
      await restore(moved.revisionId, before.liveVersion, 409)
      await send(editor, 'POST', live, delta(before, ({ diagrams }) => diagrams.delete(drawing)), 409)
      await restart()
      const restored = await read()
      assert.equal(restored.generation, result.generation)
      assert.equal((await report()).documents[0].links[0].suggestions, 0)
      assert.equal(restored.title, 'Latest')
      const current = open(restored.state), old = open(before.state)
      assert.equal(current.body.toString(), old.body.toString())
      for (const [id, value] of old.diagrams) {
        if ('source' in value) assert.deepEqual(current.diagrams.get(id), value)
      }
      for (const [id, value] of old.links) assert.deepEqual(current.links.get(id), value)
      assert.deepEqual(current.diagrams.get(drawing), sketch)
      assert.deepEqual(current.diagrams.get(picture), image)
      assert.deepEqual(current.links.get(connection), { diagramId: drawing, needsRelinking: true, original: 'Exact text', suggestions: [] })
      await restore(result.backupId, restored.liveVersion, 201)
      const undo = open((await read()).state)
      assert.deepEqual(new Map(undo.diagrams), new Map(old.diagrams))
      assert.deepEqual(new Map(undo.links), new Map(old.links))

      await publish('# Changed again\n\nExact text\n\nNew ending')
      await restore(moved.revisionId, (await read()).liveVersion, 201)
      const updated = open((await read()).state)
      const index = initProseMirrorDoc(updated.body, documentSchema)
      const anchor = updated.links.get(connection)
      const resolve = encoded => relativePositionToAbsolutePosition(updated.doc, updated.body,
        Y.decodeRelativePosition(Buffer.from(encoded, 'base64')), index.mapping)
      assert.equal(index.doc.textBetween(resolve(anchor.from), resolve(anchor.to)), 'Exact text')
      assert.equal(updated.diagrams.size, 2)
    })
  })

test('a rewritten passage reconnects on sync and restore, but a pending review needs an editor', async () => {
  const { repositoryMarkdown } = await import('../dist/repository-markdown.js')
  const { replaceVisuals } = await import('../dist/repository-visuals.js')
  const sentence = 'A backend developer asks an AI agent to implement an API and document it for a frontend developer.'
  const initial = repositoryMarkdown('guide.md', sentence + '\n\n~~~mermaid\ngraph LR\nA-->B\n~~~')
  const previous = open(initial.state)
  const drawing = randomUUID(), connection = randomUUID()
  previous.diagrams.set(drawing, { type: 'excalidraw', title: 'Drawing',
    scene: JSON.stringify([{ id: 'box', type: 'rectangle', x: 0, y: 0, width: 50, height: 80 }]) })
  previous.links.set(connection, { ...[...previous.links.values()][0], diagramId: drawing })
  const state = Buffer.from(Y.encodeStateAsUpdate(previous.doc))
  const edited = sentence.replace('implement', 'build')
  const current = repositoryMarkdown('guide.md', edited)
  const synced = repositoryMarkdown('guide.md', edited, undefined, state)
  const restored = replaceVisuals(current.state, state, randomUUID())
  for (const saved of [synced, restored]) {
    const { doc, body, links } = open(saved.state)
    const index = initProseMirrorDoc(body, documentSchema)
    const resolve = encoded => relativePositionToAbsolutePosition(doc, body,
      Y.decodeRelativePosition(Buffer.from(encoded, 'base64')), index.mapping)
    const anchor = links.get(connection)
    assert.equal(index.doc.textBetween(resolve(anchor.from), resolve(anchor.to)), edited)
  }
  const similar = edited.replace('build', 'build a new') + '\n\n' + edited.replace('build', 'build a fast')
  const ambiguous = repositoryMarkdown('guide.md', similar, undefined, synced.state)
  assert.equal(open(ambiguous.state).links.get(connection).suggestions.length, 2)
  const next = repositoryMarkdown('guide.md', edited, undefined, ambiguous.state)
  const pending = open(next.state).links.get(connection)
  assert.equal(pending.needsRelinking, true)
  assert.equal(pending.original, edited)
  assert.equal(pending.suggestions.length, 1)
})
