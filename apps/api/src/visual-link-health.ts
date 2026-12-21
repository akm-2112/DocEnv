import type { Pool, QueryResult } from 'pg'
import * as Y from 'yjs'
import type { Diagram, DiagramLink } from './document-diagrams.js'

type SyncedDocument = { id: string; title: string; path: string; collaboration_state: Buffer }

function pendingLinks(state: Buffer) {
  const doc = new Y.Doc()
  try {
    Y.applyUpdate(doc, state)
    const diagrams = doc.getMap<Diagram>('diagrams')
    return [...doc.getMap<DiagramLink>('diagramLinks')].flatMap(([linkId, link]) => {
      if (!('needsRelinking' in link)) return []
      const visual = diagrams.get(link.diagramId)
      if (!visual || 'source' in visual) return []
      return [{
        linkId, visual: visual.title, type: visual.type,
        excerpt: link.original ? Array.from(link.original).slice(0, 160).join('') : null,
        suggestions: link.suggestions?.length ?? 0,
      }]
    })
  } finally { doc.destroy() }
}

// Only scan live repository documents on demand. Bound the number of Yjs
// snapshots held at once and keep binary data out of the response.
export async function visualLinkHealth(database: Pool, projectId: string) {
  const documents = []
  let after: string | null = null
  const batchSize = 8
  let checked = 0
  while (true) {
    const result: QueryResult<SyncedDocument> = await database.query(
      `SELECT d.id, d.title, s.path, d.collaboration_state
       FROM repository_sources s JOIN documents d ON d.id = s.document_id
       WHERE s.project_id = $1 AND ($2::uuid IS NULL OR d.id > $2)
       ORDER BY d.id LIMIT $3`, [projectId, after, batchSize])
    for (const row of result.rows) {
      const links = pendingLinks(row.collaboration_state)
      if (links.length) documents.push({ id: row.id, title: row.title, path: row.path, links })
      checked++
      after = row.id
    }
    if (result.rows.length < batchSize) break
  }
  documents.sort((a, b) => a.title.localeCompare(b.title) || a.path.localeCompare(b.path))
  return { checked, documents }
}
