import type { DocumentCard } from './canvas-document'

export type Point = { x: number; y: number }
export type CanvasPosition = { x?: number | null; y?: number | null }
export type CanvasObject = Point & {
  id: string
  version: string
  kind: 'document' | 'rectangle' | 'ellipse' | 'text' | 'frame'
  width: number | null
  height: number | null
  style: Record<string, unknown>
  zIndex: number
}
export type CanvasCard = DocumentCard & CanvasObject & { kind: 'document'; preview?: string | null }
export type ConnectionEndpoints = { firstId: string; secondId: string }
export type Connection = ConnectionEndpoints & {
  id: string
  version: string
  direction: 'none' | 'forward' | 'reverse' | 'both'
  label?: string | null
}

export function connectionBetween(from: string, to: string): ConnectionEndpoints {
  return from < to ? { firstId: from, secondId: to } : { firstId: to, secondId: from }
}

export function connectionKey(connection: ConnectionEndpoints) {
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

export function objectEdgeToward({ point, size }: CardBounds, destination: Point, ellipse = false): Point {
  const dx = destination.x - point.x
  const dy = destination.y - point.y
  const x = 2 * Math.abs(dx) / size.width
  const y = 2 * Math.abs(dy) / size.height
  const distance = ellipse ? Math.hypot(x, y) : Math.max(x, y)
  if (!distance) return point
  return { x: point.x + dx / distance, y: point.y + dy / distance }
}
