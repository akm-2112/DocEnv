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
const diagram = z.union([mermaid, drawing])
const anchor = z.base64().min(4).max(256)
const link = z.object({ diagramId: id, from: anchor, to: anchor }).strict()

export function validDocumentDiagrams(document: Doc) {
  // The editor and the diagram data share the same authorization and saved Yjs snapshot.
  const diagrams = document.getMap('diagrams')
  const links = document.getMap('diagramLinks')
  return document.share.size === 3 && diagrams.size <= 50 && links.size <= 250 &&
    [...diagrams].every(([key, value]) => id.safeParse(key).success && diagram.safeParse(value).success) &&
    [...links].every(([key, value]) => id.safeParse(key).success && link.safeParse(value).success)
}
