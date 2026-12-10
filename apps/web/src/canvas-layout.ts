import type { DocumentCard } from './canvas-document'

export type Point = { x: number; y: number }
export type CanvasCard = DocumentCard & { x?: number | null; y?: number | null; preview?: string | null }
export type Connection = { firstId: string; secondId: string; label?: string | null }

export function connectionBetween(from: string, to: string): Connection {
  return from < to ? { firstId: from, secondId: to } : { firstId: to, secondId: from }
}

export function connectionKey(connection: Connection) {
  return `${connection.firstId}/${connection.secondId}`
}
