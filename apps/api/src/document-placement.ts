type Point = { x: number; y: number }
type ExistingPosition = { x: number | null; y: number | null }
export type CreationViewport = Point & { width: number; height: number }

export const canvasCoordinateLimit = 1_000_000

// The 216px-wide cards can grow taller with a title and a preview.
const columnStep = 240
const rowStep = 132
const halfNewCard = { x: 108, y: 39 }
const legacyColumns = [0, 1, -1]

export function findDocumentPosition(cards: ExistingPosition[], view: CreationViewport,
  avoid: CreationViewport[] = []): Point | undefined {
  const occupied = new Map<number, Set<number>>()
  for (const [index, card] of cards.entries()) {
    // Keep the same fallback positions as canvas-layout.ts for cards saved before coordinates were assigned.
    const deltaX = (card.x ?? 270 * legacyColumns[index % legacyColumns.length]) - view.x
    const deltaY = (card.y ?? 142 * Math.floor(index / legacyColumns.length)) - view.y
    const firstColumn = Math.ceil((deltaX - columnStep + 1) / columnStep)
    const lastColumn = Math.floor((deltaX + columnStep - 1) / columnStep)
    const firstRow = Math.ceil((deltaY - rowStep + 1) / rowStep)
    const lastRow = Math.floor((deltaY + rowStep - 1) / rowStep)
    for (let row = firstRow; row <= lastRow; row++) {
      const columns = occupied.get(row) ?? new Set<number>()
      for (let column = firstColumn; column <= lastColumn; column++) columns.add(column)
      occupied.set(row, columns)
    }
  }

  for (const area of avoid) {
    const across = area.width / 2 + halfNewCard.x, down = area.height / 2 + halfNewCard.y
    for (let row = Math.ceil((area.y - view.y - down) / rowStep); row <= (area.y - view.y + down) / rowStep; row++) {
      const columns = occupied.get(row) ?? new Set<number>()
      for (let column = Math.ceil((area.x - view.x - across) / columnStep); column <= (area.x - view.x + across) / columnStep; column++) columns.add(column)
      occupied.set(row, columns)
    }
  }

  function nearestAvailable(within: { left: number; right: number; top: number; bottom: number }) {
    const left = Math.ceil((Math.max(-canvasCoordinateLimit, within.left) - view.x) / columnStep)
    const right = Math.floor((Math.min(canvasCoordinateLimit, within.right) - view.x) / columnStep)
    const top = Math.ceil((Math.max(-canvasCoordinateLimit, within.top) - view.y) / rowStep)
    const bottom = Math.floor((Math.min(canvasCoordinateLimit, within.bottom) - view.y) / rowStep)
    if (left > right || top > bottom) return

    let best: Point | undefined
    let bestDistance = Infinity
    for (let offset = 0; offset <= Math.max(-top, bottom) && (offset * rowStep) ** 2 < bestDistance; offset++) {
      for (const row of offset === 0 ? [0] : [offset, -offset]) {
        if (row < top || row > bottom) continue
        const blocked = occupied.get(row)
        for (let step = 0; step <= Math.max(-left, right); step++) {
          const distance = (step * columnStep) ** 2 + (row * rowStep) ** 2
          if (distance >= bestDistance) break
          const column = [step, -step].find(index => index >= left && index <= right && !blocked?.has(index))
          if (column === undefined) continue
          bestDistance = distance
          best = { x: view.x + column * columnStep, y: view.y + row * rowStep }
          break
        }
      }
    }
    return best
  }

  return nearestAvailable({
    left: view.x - view.width / 2 + halfNewCard.x,
    right: view.x + view.width / 2 - halfNewCard.x,
    top: view.y - view.height / 2 + halfNewCard.y,
    bottom: view.y + view.height / 2 - halfNewCard.y,
  }) ?? nearestAvailable({
    left: -canvasCoordinateLimit, right: canvasCoordinateLimit,
    top: -canvasCoordinateLimit, bottom: canvasCoordinateLimit,
  })
}
