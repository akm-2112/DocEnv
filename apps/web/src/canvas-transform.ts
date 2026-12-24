import type { Point, CardSize } from './canvas-layout'
import type { Layout } from './canvas-history'

export type Item = { layout: Layout; size: CardSize; drawing?: boolean; frame?: boolean }
export type Box = Point & CardSize
export const corners = ['nw', 'ne', 'sw', 'se'] as const
export type Corner = typeof corners[number]

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value))
}

export function boundsOf(items: Item[]): Box {
  let x = Infinity, y = Infinity, right = -Infinity, bottom = -Infinity
  for (const { layout, size } of items) {
    x = Math.min(x, layout.x - size.width / 2)
    y = Math.min(y, layout.y - size.height / 2)
    right = Math.max(right, layout.x + size.width / 2)
    bottom = Math.max(bottom, layout.y + size.height / 2)
  }
  return { x, y, width: right - x, height: bottom - y }
}

export function translate(items: Item[], dx: number, dy: number, axis = false) {
  if (axis) {
    if (Math.abs(dx) > Math.abs(dy)) dy = 0
    else dx = 0
  }
  for (const { layout } of items) {
    dx = clamp(dx, -1e6 - layout.x, 1e6 - layout.x)
    dy = clamp(dy, -1e6 - layout.y, 1e6 - layout.y)
  }
  return items.map(({ layout }) => ({ ...layout, x: layout.x + Math.round(dx), y: layout.y + Math.round(dy) }))
}

// Scale relative to the opposite corner. Clamp the group, never individual
// cards, so relative spacing stays intact when the smallest card hits a limit.
export function resize(items: Item[], corner: Corner, dx: number, dy: number, proportional: boolean) {
  const box = boundsOf(items)
  const left = corner.endsWith('w'), top = corner.startsWith('n')
  const anchorX = box.x + (left ? box.width : 0), anchorY = box.y + (top ? box.height : 0)
  let sx = 1 + (left ? -dx : dx) / box.width
  let sy = 1 + (top ? -dy : dy) / box.height
  let minX = 0, minY = 0, maxX = Infinity, maxY = Infinity
  for (const { size, drawing, frame } of items) {
    const largest = frame ? 20000 : 4096
    minX = Math.max(minX, (drawing ? 32 : 160) / size.width)
    minY = Math.max(minY, (drawing ? 32 : 78) / size.height)
    maxX = Math.min(maxX, largest / size.width)
    maxY = Math.min(maxY, largest / size.height)
  }
  if (proportional) {
    sx = sy = clamp(Math.abs(sx - 1) > Math.abs(sy - 1) ? sx : sy, Math.max(minX, minY), Math.min(maxX, maxY))
  } else {
    sx = clamp(sx, minX, maxX)
    sy = clamp(sy, minY, maxY)
  }
  if (sx === 1 && sy === 1) return items.map(item => item.layout)
  const result = items.map(({ layout, size }) => {
    const width = Math.round(size.width * sx), height = Math.round(size.height * sy)
    if (width === size.width && height === size.height && items.length === 1) return layout
    return { ...layout, width, height,
      x: Math.round(anchorX + (layout.x - anchorX) * sx),
      y: Math.round(anchorY + (layout.y - anchorY) * sy) }
  })
  return result.some(c => Math.abs(c.x) > 1e6 || Math.abs(c.y) > 1e6)
    ? items.map(item => item.layout) : result
}

export function intersecting(items: Item[], start: Point, end: Point) {
  const left = Math.min(start.x, end.x), right = Math.max(start.x, end.x)
  const top = Math.min(start.y, end.y), bottom = Math.max(start.y, end.y)
  // A frame must be enclosed, so a box drawn inside it selects only its contents.
  return items.filter(({ frame, layout: { x, y }, size: { width, height } }) => frame
    ? x - width / 2 >= left && x + width / 2 <= right && y - height / 2 >= top && y + height / 2 <= bottom
    : x + width / 2 >= left && x - width / 2 <= right && y + height / 2 >= top && y - height / 2 <= bottom)
    .map(item => item.layout.id)
}
