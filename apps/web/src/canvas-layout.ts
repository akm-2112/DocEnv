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

export type CardSize = { width: number; height: number }
export type CardBounds = { point: Point; size: CardSize }

export function cardEdgeToward({ point, size }: CardBounds, destination: Point): Point {
  const dx = destination.x - point.x
  const dy = destination.y - point.y
  const distance = Math.max(2 * Math.abs(dx) / size.width, 2 * Math.abs(dy) / size.height)
  if (!distance) return point
  return { x: point.x + dx / distance, y: point.y + dy / distance }
}
