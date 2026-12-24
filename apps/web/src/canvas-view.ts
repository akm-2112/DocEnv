import type { CardBounds, CardSize, Point } from './canvas-layout'

export type CanvasView = Point & { scale: number }
export const initialView: CanvasView = { x: 0, y: 0, scale: 1 }
export const minScale = 0.1
export const maxScale = 4

// Scale evenly and move the center in canvas units, so the target stays in sight.
export function viewBetween(from: CanvasView, to: CanvasView, progress: number): CanvasView {
  if (progress >= 1) return to
  const scale = from.scale * (to.scale / from.scale) ** progress
  const between = (a: number, b: number) => (a / from.scale + (b / to.scale - a / from.scale) * progress) * scale
  return { scale, x: between(from.x, to.x), y: between(from.y, to.y) }
}

export function fitCards(cards: Iterable<CardBounds>, viewport: CardSize): CanvasView {
  let left = Infinity
  let top = Infinity
  let right = -Infinity
  let bottom = -Infinity
  for (const { point, size } of cards) {
    left = Math.min(left, point.x - size.width / 2)
    top = Math.min(top, point.y - size.height / 2)
    right = Math.max(right, point.x + size.width / 2)
    bottom = Math.max(bottom, point.y + size.height / 2)
  }
  if (!Number.isFinite(left) || !viewport.width || !viewport.height) return initialView

  const horizontalPadding = Math.min(48, viewport.width * 0.08)
  const verticalPadding = Math.min(64, viewport.height * 0.16)
  const scale = Math.min(1,
    (viewport.width - 2 * horizontalPadding) / (right - left),
    (viewport.height - 2 * verticalPadding) / (bottom - top),
  )
  return { x: -(left + right) / 2 * scale, y: -(top + bottom) / 2 * scale, scale }
}

export function readCanvasView(key: string): CanvasView | null {
  try {
    const view: Partial<CanvasView> | null = JSON.parse(localStorage.getItem(key) ?? 'null')
    if (view && typeof view.x === 'number' && Number.isFinite(view.x) &&
      typeof view.y === 'number' && Number.isFinite(view.y) &&
      typeof view.scale === 'number' && view.scale > 0 && view.scale <= maxScale) {
      return { x: view.x, y: view.y, scale: view.scale }
    }
  } catch {
    // Fit the cards when browser storage is unavailable or invalid.
  }
  return null
}

export function saveCanvasView(key: string, view: CanvasView) {
  try {
    localStorage.setItem(key, JSON.stringify(view))
  } catch {
    // The view is still available in this tab.
  }
}

export function zoomCanvasView(view: CanvasView, factor: number, anchor: Point): CanvasView {
  const scale = Math.max(Math.min(minScale, view.scale), Math.min(maxScale, view.scale * factor))
  const ratio = scale / view.scale
  return { scale, x: anchor.x - (anchor.x - view.x) * ratio, y: anchor.y - (anchor.y - view.y) * ratio }
}
