import { initProseMirrorDoc, prosemirrorJSONToYDoc, relativePositionToAbsolutePosition } from '@tiptap/y-tiptap'
import * as Y from 'yjs'
import { decodeState } from './document-collaboration.js'
import { documentSchema, serializeDocumentContent } from './document-content.js'
import { readSections } from './document-sections.js'

// Only splice whole blocks. Keep the original Yjs items for every unaffected
// block, including unchanged paragraphs at either end of the section.
export function replaceSectionBody(state: Buffer, sectionId: string, body: unknown[]) {
  const document = new Y.Doc()
  const invalid = { error: 422, message: 'Use valid document blocks without new headings or images.' } as const
  try {
    const fragment = document.getXmlFragment('body')
    Y.applyUpdate(document, state)
    const { doc, mapping } = initProseMirrorDoc(fragment, documentSchema)
    const target = readSections(doc.toJSON(), sectionId)
    if (!target || !target.section) return { error: 404, message: 'Section not found. Refresh the outline.' } as const
    const blocks = [...doc.content.content]
    const heading = blocks.findIndex(node => node.attrs.sectionId === sectionId)
    if (heading < 0 || target.openStart || target.openEnd) {
      return { error: 422, message: 'Section boundaries inside a container require a human edit.' } as const
    }
    const raw = body.length ? serializeDocumentContent({ type: 'doc', content: body }) : null
    if (body.length && !raw) return invalid
    const replacement = raw ? [...documentSchema.nodeFromJSON(JSON.parse(raw)).content.content] : []
    let start = heading + 1
    let end = start + target.body.length
    let left = 0
    let right = replacement.length
    while (start < end && left < right && blocks[start].eq(replacement[left])) { start++; left++ }
    while (start < end && left < right && blocks[end - 1].eq(replacement[right - 1])) { end--; right-- }
    if (start === end && left === right) return { changed: false } as const

    const inserted = replacement.slice(left, right)
    const expected = doc.type.create(null, [...blocks.slice(0, start), ...inserted, ...blocks.slice(end)])
    const forbidden = (node: typeof doc) => ['heading', 'image'].includes(node.type.name)
    for (const block of [...blocks.slice(start, end), ...inserted]) {
      let blocked = forbidden(block)
      block.descendants(node => { if (forbidden(node)) blocked = true })
      if (blocked) return invalid
    }

    const from = doc.resolve(0).posAtIndex(start)
    const to = doc.resolve(0).posAtIndex(end)
    const position = (encoded: string) => relativePositionToAbsolutePosition(
      document, fragment, Y.decodeRelativePosition(Buffer.from(encoded, 'base64')), mapping,
    )
    for (const link of document.getMap<{ from: string; to: string }>('diagramLinks').values()) {
      const a = position(link.from)
      const b = position(link.to)
      if (a === null || b === null || (a < to && b > from)) {
        return { error: 422, message: 'Cannot safely preserve a diagram link. Request a human edit.' } as const
      }
    }
    if (end > start) fragment.delete(start, end - start)
    if (inserted.length) {
      const seed = prosemirrorJSONToYDoc(documentSchema, { type: 'doc', content: inserted.map(node => node.toJSON()) }, 'body')
      try {
        fragment.insert(start, seed.getXmlFragment('body').toArray().map(node => {
          if (!(node instanceof Y.XmlElement)) throw new Error('Expected a block')
          return node.clone()
        }))
      } finally { seed.destroy() }
    }
    const merged = decodeState(Buffer.from(Y.encodeStateAsUpdate(document)))
    if (!merged || !documentSchema.nodeFromJSON(JSON.parse(merged.content)).eq(expected)) return invalid
    return { changed: true, ...merged } as const
  } catch {
    return invalid
  } finally { document.destroy() }
}
