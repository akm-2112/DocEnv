import type { DocumentCard } from './canvas-document'

export type Point = { x: number; y: number }
export type CanvasPosition = { x?: number | null; y?: number | null }
export type CanvasCard = DocumentCard & CanvasPosition & { preview?: string | null }
export type Connection = { firstId: string; secondId: string; label?: string | null }

export function connectionBetween(from: string, to: string): Connection {
  return from < to ? { firstId: from, secondId: to } : { firstId: to, secondId: from }
}

export function connectionKey(connection: Connection) {
  return `${connection.firstId}/${connection.secondId}`
}

export type CardSize = { width: number; height: number }
export type CardBounds = { point: Point; size: CardSize }
export const defaultCardSize = { width: 216, height: 78 }
const columns = [0, 1, -1]

export function cardPosition(card: CanvasPosition, index: number): Point {
  const row = Math.floor(index / columns.length)
  return { x: card.x ?? 270 * columns[index % columns.length], y: card.y ?? 142 * row }
}

export function cardEdgeToward({ point, size }: CardBounds, destination: Point): Point {
  const dx = destination.x - point.x
  const dy = destination.y - point.y
  const distance = Math.max(2 * Math.abs(dx) / size.width, 2 * Math.abs(dy) / size.height)
  if (!distance) return point
  return { x: point.x + dx / distance, y: point.y + dy / distance }
}
