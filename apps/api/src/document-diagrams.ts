import type { Doc } from 'yjs'
import { z } from 'zod'

const id = z.uuid()
const validText = z.string().regex(/^[^\u0000]*$/u)
const diagram = z.object({ title: validText.min(1).max(120), source: validText.min(1).max(16_000) }).strict()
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
