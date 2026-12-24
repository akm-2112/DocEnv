import type { Connection, End } from './canvas-arrows'
import type { Layout } from './canvas-history'
import type { Point } from './canvas-layout'
import type { Box, Item } from './canvas-transform'

// An object belongs to a frame when its center is inside. Where frames overlap,
// the top one wins. Frames never contain other frames.
function inside(at: Point, { x, y, width, height }: Layout) {
  return Math.abs(at.x - x) <= width! / 2 && Math.abs(at.y - y) <= height! / 2
}

function framesOf(items: Item[]) {
  return items.filter(item => item.frame).map(item => item.layout)
}

export function frameAt(at: Point, items: Item[]) {
  return framesOf(items).reverse().find(frame => inside(at, frame))?.id ?? null
}

// Moving a frame carries its members once, even if they are also selected.
export function withMembers(items: Item[], ids: Set<string>) {
  return items.filter(({ layout }) => ids.has(layout.id) || (layout.frameId !== null && ids.has(layout.frameId)))
}

// A free arrow end inside a frame moves with it. Resizing leaves it in place.
export function carryEnds(items: Item[], after: Layout[], lines: Connection[]) {
  const next = new Map(after.map(item => [item.id, item]))
  const moves = new Map(items.flatMap(({ frame, layout }) => {
    const to = frame && next.get(layout.id)
    return to && to.width === layout.width && to.height === layout.height && (to.x !== layout.x || to.y !== layout.y)
      ? [[layout.id, { x: to.x - layout.x, y: to.y - layout.y }]] : []
  }))
  if (!moves.size) return []
  const limit = (value: number) => Math.max(-1e6, Math.min(1e6, value))
  const carry = (end: End): End => {
    if ('id' in end) return end
    const by = moves.get(frameAt(end, items) ?? '')
    return by ? { x: limit(end.x + by.x), y: limit(end.y + by.y) } : end
  }
  return lines.flatMap(line => {
    const first = carry(line.first), second = carry(line.second)
    return first === line.first && second === line.second ? [] : [{ ...line, first, second }]
  })
}

// Dropping an object changes its frame. Moving a frame over other objects does not.
export function dropInFrames(items: Item[], after: Layout[]) {
  const moved = new Set(after.map(item => item.id))
  const still = items.filter(item => item.frame && !moved.has(item.layout.id))
  const frames = new Set(framesOf(items).map(frame => frame.id))
  return after.map(item => frames.has(item.id) || (item.frameId && moved.has(item.frameId))
    ? item : { ...item, frameId: frameAt(item, still) })
}

// Resizing only releases members left outside. It never captures anything.
export function releaseOutside(items: Item[], after: Layout[]) {
  const next = new Map(after.map(item => [item.id, item]))
  const frames = new Map(framesOf(items).map(frame => [frame.id, next.get(frame.id) ?? frame]))
  const result = new Map(next)
  for (const { layout } of items) {
    const current = next.get(layout.id) ?? layout
    const frame = current.frameId && frames.get(current.frameId)
    if (!frame || (!next.has(layout.id) && !next.has(frame.id)) || inside(current, frame)) continue
    result.set(layout.id, { ...current, frameId: null })
  }
  return [...result.values()]
}

export function contentsOf(items: Item[], box: Box) {
  const boundary = { id: '', version: '', frameId: null, ...box }
  return items.filter(item => !item.frame && !item.layout.frameId && inside(item.layout, boundary)).map(item => item.layout)
}

export function frameAround(bounds: Box): Box {
  const width = Math.ceil(bounds.width / 2) * 2 + 64, height = Math.ceil(bounds.height / 2) * 2 + 64
  return { x: Math.round(bounds.x + bounds.width / 2), y: Math.round(bounds.y + bounds.height / 2), width, height }
}
