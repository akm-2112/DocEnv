import type { Connection, End } from './canvas-arrows'
import type { Drawing } from './canvas-drawings'
import type { Point } from './canvas-layout'

export type Copied = { drawings: Drawing[]; lines: Connection[] }

const inside = (at: Point, frame: Drawing) => Math.abs(at.x - frame.x) <= frame.width / 2 && Math.abs(at.y - frame.y) <= frame.height / 2

// Copy selected drawings, the drawings inside selected frames and every arrow
// that starts and ends within the copy. Documents always stay single.
export function copyOf(drawings: Drawing[], lines: Connection[], ids: Set<string>, lineId: string | null = null): Copied {
  const copied = drawings.filter(item => ids.has(item.id) || (item.frameId !== null && ids.has(item.frameId)))
  const known = new Set(copied.map(item => item.id)), frames = copied.filter(item => item.kind === 'frame')
  const within = (end: End) => 'id' in end ? known.has(end.id) : frames.some(frame => inside(end, frame))
  return { drawings: copied, lines: lines.filter(line => (within(line.first) && within(line.second)) ||
    (line.id === lineId && !('id' in line.first) && !('id' in line.second))) }
}

export function isEmpty({ drawings, lines }: Copied) {
  return !drawings.length && !lines.length
}

export function copyBounds({ drawings, lines }: Copied) {
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity
  const add = ({ x, y }: Point, width = 0, height = 0) => {
    left = Math.min(left, x - width / 2); right = Math.max(right, x + width / 2)
    top = Math.min(top, y - height / 2); bottom = Math.max(bottom, y + height / 2)
  }
  for (const item of drawings) add(item, item.width, item.height)
  for (const { first, second } of lines) for (const end of [first, second]) if (!('id' in end)) add(end)
  return { left, top, right, bottom }
}

// Give everything a new identity and place it above the existing layers in the
// same order. `frameAt` finds the frame for drawings copied without their own.
export function pasteOf(copied: Copied, by: Point, { newId, layers, frameAt }: {
  newId: () => string
  layers: { frames: number; objects: number }
  frameAt: (at: Point) => string | null
}): Copied {
  const ids = new Map(copied.drawings.map(item => [item.id, newId()]))
  const next = { ...layers }
  const shift = ({ x, y }: Point) => ({ x: Math.round(x + by.x), y: Math.round(y + by.y) })
  const drawings = [...copied.drawings].sort((a, b) => a.zIndex - b.zIndex || (a.id < b.id ? -1 : 1)).map(item => {
    const at = shift(item), band = item.kind === 'frame' ? 'frames' : 'objects'
    const zIndex = next[band]
    next[band] += 1024
    return { ...item, ...at, zIndex, id: ids.get(item.id)!, version: '',
      frameId: item.kind === 'frame' ? null : (item.frameId && ids.get(item.frameId)) || frameAt(at) }
  })
  const end = (value: End): End => 'id' in value ? { id: ids.get(value.id)! } : shift(value)
  return { drawings, lines: copied.lines.map(line => ({ ...line, id: newId(), version: '', first: end(line.first), second: end(line.second) })) }
}
