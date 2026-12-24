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
  frameId: string | null
}
export type CanvasCard = DocumentCard & CanvasObject & { kind: 'document'; preview?: string | null; createdAt: string; updatedAt: string }
export type ConnectionEndpoints = { firstId: string; secondId: string }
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
