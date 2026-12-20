import { randomUUID } from 'node:crypto'
import type { JSONContent } from '@tiptap/core'
import { absolutePositionToRelativePosition, initProseMirrorDoc, prosemirrorJSONToYDoc } from '@tiptap/y-tiptap'
import * as Y from 'yjs'
import { preserveVisuals } from './repository-visuals.js'
import { documentSchema } from './document-content.js'

// Older syncs stored Mermaid as top-level code blocks. Test the saved body,
// not a client-supplied flag, so retrying an upgrade cannot add a revision.
export const needsMermaidRefresh = `jsonb_path_exists(d.content,
  '$.content[*] ? (@.type == "codeBlock" && @.attrs.language like_regex "^mermaid([[:space:]]|$)" flag "i")')`

export function extractDiagrams(body: JSONContent) {
  const blocks: JSONContent[] = []
  const diagrams: { source: string; paragraph?: number }[] = []
  let previous: JSONContent | undefined
  for (const block of body.content ?? []) {
    if (block.type === 'codeBlock' && /^mermaid(?:\s|$)/i.test(block.attrs?.language ?? '')) {
      const source = documentSchema.nodeFromJSON(block).textContent
      if (!source.trim() || source.length > 16_000 || diagrams.length >= 50) throw new Error('Invalid Mermaid block')
      const linked = previous?.type === 'paragraph' && documentSchema.nodeFromJSON(previous).textContent.trim()
      diagrams.push({ source, paragraph: linked ? blocks.length - 1 : undefined })
    } else {
      blocks.push(block)
    }
    // Adjacent diagrams must not both attach to the same paragraph.
    previous = block
  }
  if (diagrams.length) body.content = blocks.length ? blocks : [{ type: 'paragraph' }]
  return diagrams
}

export function repositoryState(body: JSONContent, diagrams: ReturnType<typeof extractDiagrams>, previous?: Buffer) {
  const document = prosemirrorJSONToYDoc(documentSchema, body, 'body')
  try {
    if (diagrams.length) {
      const fragment = document.getXmlFragment('body')
      const { doc, mapping } = initProseMirrorDoc(fragment, documentSchema)
      const anchor = (pos: number) => Buffer.from(Y.encodeRelativePosition(
        absolutePositionToRelativePosition(pos, fragment, mapping),
      )).toString('base64')
      diagrams.forEach(({ source, paragraph }, sourceOrder) => {
        const diagramId = randomUUID()
        document.getMap('diagrams').set(diagramId, {
          title: 'Mermaid diagram ' + (sourceOrder + 1), source, sourceOrder,
        })
        if (paragraph === undefined) return
        const from = doc.resolve(0).posAtIndex(paragraph) + 1
        const to = from + doc.child(paragraph).content.size
        document.getMap('diagramLinks').set(randomUUID(), { diagramId, from: anchor(from), to: anchor(to) })
      })
    }
    if (previous) preserveVisuals(previous, document)
    return Buffer.from(Y.encodeStateAsUpdate(document))
  } finally { document.destroy() }
}
