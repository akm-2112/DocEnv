import type { Doc } from 'yjs'
import type { Diagram, DiagramLink } from './document-diagram-links'

function passages(doc: Doc) {
  const groups = new Map<string, string[]>()
  for (const link of doc.getMap<DiagramLink>('diagramLinks').values()) {
    const { diagramId } = link
    const links = groups.get(diagramId) ?? []
    links.push('from' in link ? link.from + ':' + link.to : 'unresolved')
    groups.set(diagramId, links)
  }
  return groups
}

export function compareVisuals(before: Doc, after: Doc) {
  const previous = before.getMap<Diagram>('diagrams')
  const current = after.getMap<Diagram>('diagrams')
  const oldLinks = passages(before), newLinks = passages(after)
  return [...new Set([...previous.keys(), ...current.keys()])].map(id => {
    const old = previous.get(id), next = current.get(id)
    const modified = old && next && (old.title !== next.title ||
      ('source' in old ? !('source' in next) || old.source !== next.source :
        'src' in old ? !('src' in next) || old.src !== next.src : !('scene' in next) || old.scene !== next.scene))
    const status = !old ? 'Added' : !next ? 'Removed' : modified ? 'Modified' : null
    const linksChanged = Boolean(old && next && oldLinks.get(id)?.sort().join() !== newLinks.get(id)?.sort().join())
    return { id, old, next, status, linksChanged }
  })
}
