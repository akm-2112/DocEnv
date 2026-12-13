import { createHash, randomUUID } from 'node:crypto'
import * as Y from 'yjs'
import { z } from 'zod'
import { documentSchema } from './document-content.js'

const identifier = z.uuid()

// Old clients and snapshots can omit IDs. Derive a repeatable fallback from
// the original CRDT item, never the title, level or position in the document.
function itemId(element: Y.XmlElement) {
  const item = Y.createRelativePositionFromTypeIndex(element, 0).type!
  const bytes = createHash('sha256').update(`section:${item.client}:${item.clock}`).digest()
  bytes[6] = (bytes[6] & 15) | 128
  bytes[8] = (bytes[8] & 63) | 128
  return bytes.subarray(0, 16).toString('hex').replace(/^(.{8})(.{4})(.{4})(.{4})(.+)$/, '$1-$2-$3-$4-$5')
}

function headings(body: Y.XmlFragment) {
  const result: Y.XmlElement[] = []
  for (const node of body.createTreeWalker(() => true)) {
    if (node instanceof Y.XmlElement && node.nodeName === 'heading') result.push(node)
  }
  return result
}

export function sectionOwners(body: Y.XmlFragment) {
  return new Map(headings(body).map(node => [node.getAttribute('sectionId'), node]))
}

export function ensureSectionIds(body: Y.XmlFragment, previous = new Map<string | undefined, Y.XmlElement>()) {
  const nodes = new Set(headings(body))
  const seen = new Set<string>()
  for (const node of nodes) {
    let id = node.getAttribute('sectionId')
    const owner = previous.get(id)
    // A copy pasted above its source must not take the original's identity.
    if (!id || !identifier.safeParse(id).success || seen.has(id) ||
        (owner && owner !== node && nodes.has(owner) && owner.getAttribute('sectionId') === id)) {
      id = itemId(node)
      if (seen.has(id) || (previous.has(id) && previous.get(id) !== node)) id = randomUUID()
      node.setAttribute('sectionId', id)
    }
    seen.add(id)
  }
}

export function needsSectionIds(content: unknown) {
  const seen = new Set<string>()
  function check(value: unknown): boolean {
    const node = value as { type: string; attrs?: { sectionId?: string }; content?: unknown[] }
    if (node.type === 'heading') {
      const id = node.attrs?.sectionId
      if (!id || seen.has(id) || !identifier.safeParse(id).success) return true
      seen.add(id)
    }
    return node.content?.some(check) ?? false
  }
  return check(content)
}

type Section = { id: string; level: number; title: string; children: Section[] }

export function readSections(content: unknown, target?: string) {
  const document = documentSchema.nodeFromJSON(content)
  const outline: Section[] = []
  const stack: Section[] = []
  let match: { id: string; title: string; level: number; parentId: string | null } | undefined
  let from = -1
  let to = document.content.size
  document.descendants((node, position) => {
    if (node.type.name !== 'heading') return
    if (from >= 0 && to === document.content.size) to = position
    const { level, sectionId: id } = node.attrs
    const title = node.textBetween(0, node.content.size, '', ' ').trim()
    while (stack.length && stack.at(-1)!.level >= level) stack.pop()
    const parent = stack.at(-1)
    const section: Section = { id, title, level, children: [] }
    const siblings = parent?.children ?? outline
    siblings.push(section)
    stack.push(section)
    if (target && id === target) {
      match = { id, level, title, parentId: parent?.id ?? null }
      from = position + node.nodeSize
    }
  })
  if (!target) return { outline }
  if (!match) return null
  const slice = document.slice(from, to)
  return { section: match, body: slice.content.toJSON() ?? [], openStart: slice.openStart, openEnd: slice.openEnd }
}
