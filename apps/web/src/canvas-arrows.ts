import type { CardSize, Point } from './canvas-layout'
import type { Drawing, DrawingStyle } from './canvas-drawings'

export const directions = ['none', 'forward', 'reverse', 'both'] as const
export const routes = ['straight', 'elbow'] as const
export type End = { id: string } | Point
export type ArrowStyle = Pick<DrawingStyle, 'color' | 'stroke' | 'weight'>
export type Connection = {
  id: string
  version: string
  first: End
  second: End
  direction: typeof directions[number]
  route: typeof routes[number]
  label: string | null
  style: ArrowStyle
}
// Free ends have no size.
export type Place = { point: Point; size?: CardSize; ellipse?: boolean }
export type Target = Required<Place> & { id: string }

export const defaultArrow: Pick<Connection, 'direction' | 'route' | 'label' | 'style'> = {
  direction: 'forward', route: 'straight', label: null, style: { color: 'neutral', stroke: 'solid', weight: 2 },
}
const gap = 6

export function isAttached(end: End): end is { id: string } {
  return 'id' in end
}

export function attachedLines(lines: Connection[], ids: Set<string>) {
  return lines.filter(line => [line.first, line.second].some(end => isAttached(end) && ids.has(end.id)))
}

// Two objects share at most one connection, whichever way it points.
export function sameEnds(lines: Connection[], first: End, second: End, except?: string) {
  if (!isAttached(first) || !isAttached(second)) return
  const pair = [first.id, second.id]
  return lines.find(line => line.id !== except && isAttached(line.first) && isAttached(line.second) &&
    pair.includes(line.first.id) && pair.includes(line.second.id))
}

export function freeEnd({ x, y }: Point): Point {
  const limit = (value: number) => Math.max(-1e6, Math.min(1e6, Math.round(value)))
  return { x: limit(x), y: limit(y) }
}

export function shiftLine(line: Connection, dx: number, dy: number): Connection {
  const shift = (end: End) => isAttached(end) ? end : freeEnd({ x: end.x + dx, y: end.y + dy })
  return { ...line, first: shift(line.first), second: shift(line.second) }
}

export function contains({ point, size, ellipse }: Target, at: Point, margin = 0) {
  const x = 2 * Math.abs(at.x - point.x) / (size.width + 2 * margin)
  const y = 2 * Math.abs(at.y - point.y) / (size.height + 2 * margin)
  return (ellipse ? Math.hypot(x, y) : Math.max(x, y)) <= 1
}

// Attach to the topmost object under the point, then to one just outside it.
// Stay free when the object surrounds the other end, such as an arrow drawn
// inside a large rectangle. Objects are ordered from bottom to top.
export function endAt(at: Point, objects: Target[], other: End, margin: number, free = false): End {
  const top = [...objects].reverse()
  const hit = free ? undefined : top.find(item => contains(item, at)) ?? top.find(item => contains(item, at, margin))
  if (!hit) return freeEnd(at)
  if (!isAttached(other)) return contains(hit, other) ? freeEnd(at) : { id: hit.id }
  const target = objects.find(item => item.id === other.id)
  const surrounds = target && [-1, 1].every(side => contains(hit,
    { x: target.point.x + side * target.size.width / 2, y: target.point.y + side * target.size.height / 2 }))
  return surrounds ? freeEnd(at) : { id: hit.id }
}

export function objectEdgeToward({ point, size, ellipse }: Place, toward: Point): Point {
  const dx = toward.x - point.x, dy = toward.y - point.y
  if (!size) return point
  const x = 2 * Math.abs(dx) / size.width, y = 2 * Math.abs(dy) / size.height
  const ratio = ellipse ? Math.hypot(x, y) : Math.max(x, y)
  return ratio ? { x: point.x + dx / ratio, y: point.y + dy / ratio } : point
}

function straight(a: Place, b: Place): Point[] {
  const length = Math.hypot(b.point.x - a.point.x, b.point.y - a.point.y)
  if (!length) return [a.point, b.point]
  const ux = (b.point.x - a.point.x) / length, uy = (b.point.y - a.point.y) / length
  const start = objectEdgeToward(a, b.point), end = objectEdgeToward(b, a.point)
  const space = (end.x - start.x) * ux + (end.y - start.y) * uy
  // Overlapping objects have no space between their borders.
  if (space <= 0) return [a.point, b.point]
  const inset = Math.min(gap, space / 4)
  const from = a.size ? inset : 0, to = b.size ? inset : 0
  return [{ x: start.x + ux * from, y: start.y + uy * from }, { x: end.x - ux * to, y: end.y - uy * to }]
}

export function arrowPoints(a: Place, b: Place, route: Connection['route']): Point[] {
  if (route === 'straight') return straight(a, b)
  const dx = b.point.x - a.point.x, dy = b.point.y - a.point.y
  const none = { width: 0, height: 0 }
  const from = a.size ?? none, to = b.size ?? none
  const spaceX = Math.abs(dx) - (from.width + to.width) / 2, spaceY = Math.abs(dy) - (from.height + to.height) / 2
  if (Math.max(spaceX, spaceY) <= 0) return straight(a, b)
  // Leave through the sides with the most room between them, and turn halfway.
  const across = spaceX >= spaceY
  const space = across ? spaceX : spaceY, sign = Math.sign(across ? dx : dy)
  const inset = Math.min(gap, space / 4)
  const along = (end: Place, size: CardSize, way: number) =>
    (across ? end.point.x + way * size.width / 2 : end.point.y + way * size.height / 2) + (end.size ? way * inset : 0)
  const start = along(a, from, sign), end = along(b, to, -sign), middle = (start + end) / 2
  if (across) {
    if (!dy) return [{ x: start, y: a.point.y }, { x: end, y: b.point.y }]
    return [{ x: start, y: a.point.y }, { x: middle, y: a.point.y }, { x: middle, y: b.point.y }, { x: end, y: b.point.y }]
  }
  if (!dx) return [{ x: a.point.x, y: start }, { x: b.point.x, y: end }]
  return [{ x: a.point.x, y: start }, { x: a.point.x, y: middle }, { x: b.point.x, y: middle }, { x: b.point.x, y: end }]
}

function toward(from: Point, to: Point, distance: number): Point {
  const length = Math.hypot(to.x - from.x, to.y - from.y) || 1
  return { x: from.x + (to.x - from.x) * distance / length, y: from.y + (to.y - from.y) * distance / length }
}
const draw = ({ x, y }: Point) => `${+x.toFixed(2)} ${+y.toFixed(2)}`
const lengthOf = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.y - a.y)

export function linePath(points: Point[]) {
  let path = 'M' + draw(points[0])
  for (let i = 1; i < points.length - 1; i++) {
    const corner = points[i]
    const radius = Math.min(12, lengthOf(points[i - 1], corner) / 2, lengthOf(corner, points[i + 1]) / 2)
    path += `L${draw(toward(corner, points[i - 1], radius))}Q${draw(corner)} ${draw(toward(corner, points[i + 1], radius))}`
  }
  return path + 'L' + draw(points[points.length - 1])
}

// Open chevrons, kept solid when the line itself is dashed or dotted.
export function headPath(points: Point[], direction: Connection['direction'], weight: number) {
  function head(tip: Point, from: Point) {
    const length = lengthOf(tip, from)
    if (!length) return ''
    const size = Math.min(8 + weight * 2, length)
    const angle = Math.atan2(from.y - tip.y, from.x - tip.x)
    const [left, right] = [-0.5, 0.5].map(turn => ({ x: tip.x + size * Math.cos(angle + turn), y: tip.y + size * Math.sin(angle + turn) }))
    return `M${draw(left)}L${draw(tip)}L${draw(right)}`
  }
  const last = points.length - 1
  return (direction === 'forward' || direction === 'both' ? head(points[last], points[last - 1]) : '') +
    (direction === 'reverse' || direction === 'both' ? head(points[0], points[1]) : '')
}

export function middleOf(points: Point[]): Point {
  let left = points.slice(1).reduce((sum, point, i) => sum + lengthOf(points[i], point), 0) / 2
  for (let i = 1; i < points.length; i++) {
    const length = lengthOf(points[i - 1], points[i])
    if (left <= length) return toward(points[i - 1], points[i], left)
    left -= length
  }
  return points[0]
}

export function connectionPayload(before: Connection[], after: Connection[]) {
  const versions = new Map(before.map(item => [item.id, item.version]))
  return after.length ? after.map(({ id, version: _, ...connection }) => ({ id, version: versions.get(id) ?? null, connection }))
    : before.map(({ id, version }) => ({ id, version, connection: null }))
}

// A connection inside a shape would be hidden behind its fill.
export function isCovered(points: Point[], drawings: Drawing[]) {
  return drawings.some(({ kind, x, y, width, height }) => kind !== 'text' && [points[0], points[points.length - 1]].every(at =>
    contains({ id: '', point: { x, y }, size: { width, height }, ellipse: kind === 'ellipse' }, at)))
}
