import type { CanvasCard } from './canvas-layout'

export type ExplorerDocument = Pick<CanvasCard, 'id' | 'title' | 'frameId' | 'createdAt' | 'updatedAt'>
export type ExplorerFrame = { id: string; label: string }
export const sorts = { 'name': 'Name A–Z', 'name-desc': 'Name Z–A', 'updated': 'Recently updated', 'created': 'Recently created' } as const
export type Sort = keyof typeof sorts
export type ExplorerGroup = ExplorerFrame & { documents: ExplorerDocument[] }

const names = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })
const matches = (text: string, filter: string) => text.toLocaleLowerCase().includes(filter)

export function sortDocuments(documents: ExplorerDocument[], sort: Sort) {
  return [...documents].sort((a, b) =>
    (sort === 'updated' ? Date.parse(b.updatedAt) - Date.parse(a.updatedAt)
      : sort === 'created' ? Date.parse(b.createdAt) - Date.parse(a.createdAt)
      : sort === 'name-desc' ? names.compare(b.title, a.title) : 0)
    || names.compare(a.title, b.title) || (a.id < b.id ? -1 : 1))
}

// A matching frame name keeps all of its documents. Empty groups stay hidden.
export function exploreDocuments(documents: ExplorerDocument[], frames: ExplorerFrame[], options: { filter: string; sort: Sort; grouped: boolean }) {
  const filter = options.filter.trim().toLocaleLowerCase()
  const byId = new Map(frames.map(frame => [frame.id, frame]))
  const frameOf = (doc: ExplorerDocument) => doc.frameId ? byId.get(doc.frameId) : undefined
  const found = sortDocuments(documents.filter(doc => matches(doc.title, filter) || matches(frameOf(doc)?.label ?? '', filter)), options.sort)
  if (!options.grouped) return { groups: [] as ExplorerGroup[], documents: found }
  const groups = new Map<string, ExplorerGroup>()
  for (const doc of found) {
    const frame = frameOf(doc)
    if (!frame) continue
    const group = groups.get(frame.id) ?? { id: frame.id, label: frame.label, documents: [] }
    group.documents.push(doc)
    groups.set(frame.id, group)
  }
  return {
    groups: [...groups.values()].sort((a, b) => names.compare(a.label, b.label) || (a.id < b.id ? -1 : 1)),
    documents: found.filter(doc => !frameOf(doc)),
  }
}
