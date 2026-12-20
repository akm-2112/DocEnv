import { absolutePositionToRelativePosition, initProseMirrorDoc, relativePositionToAbsolutePosition } from '@tiptap/y-tiptap'
import * as Y from 'yjs'
import { documentSchema } from './document-content.js'
import type { Diagram, DiagramLink } from './document-diagrams.js'

function index(document: Y.Doc) {
  const fragment = document.getXmlFragment('body')
  const { doc, mapping } = initProseMirrorDoc(fragment, documentSchema)
  const paragraphs: { start: number; text: string; heading: string }[] = []
  let heading = ''
  doc.descendants((node, pos) => {
    if (node.type.name === 'heading') heading = node.textContent
    if (node.type.name === 'paragraph') {
      paragraphs.push({ start: pos + 1, text: node.textBetween(0, node.content.size, '', '\n'), heading })
    }
  })
  return {
    paragraphs,
    resolve: (value: string) => relativePositionToAbsolutePosition(document, fragment,
      Y.decodeRelativePosition(Buffer.from(value, 'base64')), mapping),
    encode: (pos: number) => Buffer.from(Y.encodeRelativePosition(
      absolutePositionToRelativePosition(pos, fragment, mapping))).toString('base64'),
  }
}

type Index = ReturnType<typeof index>

// A sync replaces the entire Yjs fragment. Only reuse a passage when its
// text is unique or its heading and adjacent text disambiguate it.
function reconnect(link: DiagramLink, before: Index, after: Index): DiagramLink {
  const missing = { diagramId: link.diagramId, needsRelinking: true } as const
  if (!('from' in link)) return missing
  let from, to
  try {
    from = before.resolve(link.from)
    to = before.resolve(link.to)
  } catch { return missing }
  if (from === null || to === null || from >= to) return missing
  const old = before.paragraphs.find(p => p.start <= from && p.start + p.text.length >= to)
  if (!old) return missing
  const text = old.text.slice(from - old.start, to - old.start)
  if (!text.trim()) return missing
  const left = old.text.slice(Math.max(0, from - old.start - 32), from - old.start)
  const right = old.text.slice(to - old.start, to - old.start + 32)
  let best = -1
  let at: number | undefined
  for (const p of after.paragraphs) {
    for (let i = p.text.indexOf(text); i >= 0; i = p.text.indexOf(text, i + 1)) {
      let score = p.heading && p.heading === old.heading ? 1 : 0
      if (left && i >= left.length && p.text.startsWith(left, i - left.length)) score++
      if (right && p.text.startsWith(right, i + text.length)) score++
      if (score === best) at = undefined
      if (score > best) {
        best = score
        at = p.start + i
      }
    }
  }
  return at === undefined ? missing : { diagramId: link.diagramId, from: after.encode(at), to: after.encode(at + text.length) }
}

export function preserveVisuals(state: Buffer, next: Y.Doc) {
  const previous = new Y.Doc()
  try {
    Y.applyUpdate(previous, state)
    const local = new Set<string>()
    for (const [id, diagram] of previous.getMap<Diagram>('diagrams')) {
      if ('source' in diagram) continue
      next.getMap('diagrams').set(id, diagram)
      local.add(id)
    }
    if (!local.size) return
    const before = index(previous), after = index(next)
    for (const [id, link] of previous.getMap<DiagramLink>('diagramLinks')) {
      if (local.has(link.diagramId)) next.getMap('diagramLinks').set(id, reconnect(link, before, after))
    }
  } finally { previous.destroy() }
}
