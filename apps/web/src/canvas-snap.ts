import type { Point } from './canvas-layout'

export type Rect = { left: number; top: number; right: number; bottom: number }
export type Guide = { axis: 'x' | 'y'; at: number; from: number; to: number }
export type SnapOptions = { targets: Rect[]; reach: number; grid: boolean }
export type SnapSettings = { objects: boolean; grid: boolean }
export const gridStep = 16
type Axis = Guide['axis']

function linesOf(rect: Rect, axis: Axis) {
  const [start, end] = axis === 'x' ? [rect.left, rect.right] : [rect.top, rect.bottom]
  return [start, (start + end) / 2, end]
}

// The smallest shift that lines one of these values up with a nearby object.
// Without one, the optional grid rounds the first value.
function shift(values: number[], axis: Axis, { targets, reach, grid }: SnapOptions) {
  let best: number | undefined
  for (const target of targets) {
    for (const line of linesOf(target, axis)) {
      for (const value of values) {
        const delta = line - value
        if (Math.abs(delta) <= reach && (best === undefined || Math.abs(delta) < Math.abs(best))) best = delta
      }
    }
  }
  return best ?? (grid ? Math.round(values[0] / gridStep) * gridStep - values[0] : 0)
}

export function snapRect(rect: Rect, options: SnapOptions): Point {
  return { x: shift(linesOf(rect, 'x'), 'x', options), y: shift(linesOf(rect, 'y'), 'y', options) }
}

export function snapPoint(point: Point, options: SnapOptions): Point {
  return { x: point.x + shift([point.x], 'x', options), y: point.y + shift([point.y], 'y', options) }
}

// Show a line for every alignment in the final position. Rounding to whole units
// can leave a center half a unit away.
export function guidesFor(rect: Rect, targets: Rect[], moving: { x: number[]; y: number[] } = { x: linesOf(rect, 'x'), y: linesOf(rect, 'y') }) {
  const guides = new Map<string, Guide>()
  for (const target of targets) {
    for (const axis of ['x', 'y'] as const) {
      const [a, b] = axis === 'x' ? [rect.top, target.top] : [rect.left, target.left]
      const [c, d] = axis === 'x' ? [rect.bottom, target.bottom] : [rect.right, target.right]
      for (const at of linesOf(target, axis)) {
        if (!moving[axis].some(value => Math.abs(value - at) < 0.75)) continue
        const key = axis + at, known = guides.get(key)
        guides.set(key, { axis, at, from: Math.min(a, b, known?.from ?? Infinity), to: Math.max(c, d, known?.to ?? -Infinity) })
      }
    }
  }
  return [...guides.values()]
}
