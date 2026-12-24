import type { Point } from './canvas-layout'

export const colors = ['neutral', 'red', 'orange', 'amber', 'green', 'blue', 'purple', 'pink'] as const
export const drawingTools = ['rectangle', 'ellipse', 'text'] as const
export type DrawingKind = typeof drawingTools[number] | 'frame'
export type DrawingStyle = {
  color: typeof colors[number]
  fill: 'soft' | 'transparent' | 'solid'
  stroke: 'solid' | 'dashed' | 'dotted'
  weight: 1 | 2 | 4
  size: 14 | 18 | 24 | 36
  bold: boolean
  align: 'left' | 'center' | 'right'
}
export type Drawing = Point & {
  id: string
  version: string
  kind: DrawingKind
  width: number
  height: number
  label: string
  style: DrawingStyle
  zIndex: number
  frameId: string | null
}

export const defaultStyle: DrawingStyle = {
  color: 'blue', fill: 'soft', stroke: 'solid', weight: 2, size: 18, bold: false, align: 'center',
}
export const textStyle: DrawingStyle = { ...defaultStyle, color: 'neutral', align: 'left', fill: 'transparent' }
export const frameStyle: DrawingStyle = { ...defaultStyle, color: 'neutral', align: 'left' }

export function drawingBox(kind: DrawingKind, start: Point, end?: Point, constrain = false) {
  const dx = end ? end.x - start.x : 0
  const dy = end ? end.y - start.y : 0
  const fixed = constrain && kind !== 'text' && kind !== 'frame'
  const [wide, high] = kind === 'text' ? [224, 44] : kind === 'frame' ? [480, 320] : [184, 112]
  const limit = (n: number) => Math.max(32, Math.min(kind === 'frame' ? 20000 : 4096, Math.round(n)))
  const width = end ? limit(fixed ? Math.max(Math.abs(dx), Math.abs(dy)) : Math.abs(dx)) : wide
  const height = fixed ? width : end ? limit(Math.abs(dy)) : high
  const coord = (v: number) => Math.max(-1e6, Math.min(1e6, Math.round(v)))
  return { width, height,
    x: coord(start.x + (end ? (dx < 0 ? -1 : 1) * width / 2 : 0)),
    y: coord(start.y + (end ? (dy < 0 ? -1 : 1) * height / 2 : 0)) }
}

export function drawingPayload(before: Drawing[], after: Drawing[]) {
  const original = new Map(before.map(item => [item.id, item.version]))
  return after.length ? after.map(({ id, version: _, ...drawing }) =>
    ({ id, version: original.get(id) ?? null, drawing })) : before.map(({ id, version }) => ({ id, version, drawing: null }))
}

// Apply a label edit to the latest shared drawing. A teammate can move, resize or
// recolor it while someone types. Only a different label needs a decision.
export function labelChange(opened: Drawing, latest: Drawing | undefined, label: string, height: number, replace = false) {
  if (opened.version && !latest && !replace) return 'removed' as const
  if (latest && latest.label !== opened.label && latest.label !== label && !replace) return 'changed' as const
  const base = latest ?? { ...opened, version: '' }
  const grown = Math.max(base.height, height)
  const after = { ...base, label, height: grown, y: base.y + Math.round((grown - base.height) / 2) }
  return { before: latest ? [latest] : [], after }
}
