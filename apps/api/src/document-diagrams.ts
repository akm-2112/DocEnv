import type { Doc } from 'yjs'
import { z } from 'zod'

const id = z.uuid()
const validText = z.string().regex(/^[^\u0000]*$/u)
const mermaid = z.object({ title: validText.min(1).max(120), source: validText.min(1).max(16_000), sourceOrder: z.number().int().min(0).max(49).optional() }).strict()
const drawingCoordinate = z.number().min(-100_000).max(100_000)
const drawingSize = z.number().min(0).max(100_000)
const elements = z.array(z.object({
  id: z.string().min(1).max(120),
  type: z.enum(['rectangle', 'diamond', 'ellipse', 'arrow', 'line', 'freedraw', 'text', 'frame']),
  x: drawingCoordinate, y: drawingCoordinate, width: drawingSize, height: drawingSize,
  link: z.null().optional(),
})).min(1).max(250)
const drawing = z.object({
  type: z.literal('excalidraw'),
  title: validText.min(1).max(120),
  scene: z.string().min(1).max(128_000).refine(value => {
    try {
      return elements.safeParse(JSON.parse(value)).success
    } catch {
      return false
    }
  }),
}).strict()
const image = z.object({
  type: z.literal('image'), title: validText.min(1).max(120),
  src: z.string().regex(/^\/api\/projects\/[a-f0-9-]{36}\/images\/[a-f0-9-]{36}$/),
}).strict()
const diagram = z.union([mermaid, drawing, image])
export type Diagram = z.infer<typeof diagram>
const anchor = z.base64().min(4).max(256)
const link = z.union([
  z.object({ diagramId: id, from: anchor, to: anchor }).strict(),
  z.object({ diagramId: id, needsRelinking: z.literal(true),
    original: validText.max(1024).optional(),
    suggestions: z.array(z.object({ from: anchor, to: anchor }).strict()).max(3).optional(),
  }).strict(),
])
export type DiagramLink = z.infer<typeof link>

export function validDocumentDiagrams(document: Doc) {
  // The editor and the diagram data share the same authorization and saved Yjs snapshot.
  const diagrams = document.getMap('diagrams')
  const links = document.getMap('diagramLinks')
  return document.share.size === 3 && diagrams.size <= 50 && links.size <= 250 &&
    [...diagrams].every(([key, value]) => id.safeParse(key).success && diagram.safeParse(value).success) &&
    [...links].every(([key, value]) => id.safeParse(key).success && link.safeParse(value).success)
}

// Capture the protected Yjs entries before applying a client delta. Replacing
// even identical text can invalidate relative positions, so reject body edits.
export function guardRepositoryVisuals(doc: Doc, projectId: string) {
  const diagrams = doc.getMap<Diagram>('diagrams')
  const links = doc.getMap<DiagramLink>('diagramLinks')
  const git = new Map([...diagrams].filter(([, value]) => 'source' in value))
  const protectedLinks = new Map([...links].filter(([, link]) => git.has(link.diagramId)))
  let bodyChanged = false
  doc.getXmlFragment('body').observeDeep(() => { bodyChanged = true })
  return () => {
    if (bodyChanged) return null
    for (const [key, value] of git) if (diagrams.get(key) !== value) return null
    for (const [key, value] of protectedLinks) if (links.get(key) !== value) return null
    const images = new Set<string>()
    for (const [key, value] of diagrams) {
      if ('source' in value && !git.has(key)) return null
      if ('src' in value) {
        const prefix = '/api/projects/' + projectId + '/images/'
        const imageId = value.src.slice(prefix.length)
        if (!value.src.startsWith(prefix) || !id.safeParse(imageId).success) return null
        images.add(imageId)
      }
    }
    for (const [key, link] of links) {
      if (!diagrams.has(link.diagramId) || (git.has(link.diagramId) && !protectedLinks.has(key))) return null
    }
    return [...images]
  }
}
