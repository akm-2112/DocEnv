import type { Rect } from './canvas-snap'

export type Layer = { id: string; zIndex: number; rect: Rect }
export type ArrangeStep = 'front' | 'forward' | 'backward' | 'back'
export const layerGap = 1024

export function overlaps(a: Rect, b: Rect) {
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom
}

export function encloses(outer: Rect, inner: Rect) {
  return outer.left <= inner.left && outer.right >= inner.right && outer.top <= inner.top && outer.bottom >= inner.bottom
}

export function byLayer(a: { id: string; zIndex: number }, b: { id: string; zIndex: number }) {
  return a.zIndex - b.zIndex || (a.id < b.id ? -1 : 1)
}

// Return only the layers that change. One step passes the next object that
// overlaps the selection, because passing a distant one would show no change.
export function arrange(layers: Layer[], ids: Set<string>, step: ArrangeStep) {
  const sorted = [...layers].sort(byLayer)
  const chosen = sorted.filter(item => ids.has(item.id)), rest = sorted.filter(item => !ids.has(item.id))
  if (!chosen.length || !rest.length) return []
  let at = step === 'front' ? rest.length : 0
  if (step === 'forward' || step === 'backward') {
    const touches = (item: Layer) => chosen.some(one => overlaps(one.rect, item.rect))
    if (step === 'forward') {
      const next = sorted.slice(sorted.indexOf(chosen[0])).find(item => !ids.has(item.id) && touches(item))
      if (!next) return []
      at = rest.indexOf(next) + 1
    } else {
      const next = sorted.slice(0, sorted.indexOf(chosen[chosen.length - 1])).reverse().find(item => !ids.has(item.id) && touches(item))
      if (!next) return []
      at = rest.indexOf(next)
    }
  }
  const order = [...rest.slice(0, at), ...chosen, ...rest.slice(at)]
  if (order.every((item, i) => item === sorted[i])) return []

  const below = rest[at - 1]?.zIndex, above = rest[at]?.zIndex
  const spacing = below === undefined || above === undefined ? layerGap : (above - below) / (chosen.length + 1)
  const start = below ?? above! - layerGap * (chosen.length + 1)
  if (spacing >= 1) return chosen.map((item, i) => ({ id: item.id, zIndex: start + Math.floor(spacing * (i + 1)) }))
  // No room left between the neighbors. Space everything out again.
  return order.map((item, i) => ({ id: item.id, zIndex: (i + 1) * layerGap }))
    .filter(item => sorted.find(old => old.id === item.id)!.zIndex !== item.zIndex)
}

// New objects go on top. A filled shape drawn around others starts behind them.
export function newLayer(layers: Layer[], filled?: Rect) {
  const sorted = [...layers].sort(byLayer)
  const first = filled ? sorted.findIndex(item => encloses(filled, item.rect)) : -1
  if (first >= 0) {
    const above = sorted[first].zIndex, below = sorted[first - 1]?.zIndex ?? above - 2 * layerGap
    const middle = Math.floor((below + above) / 2)
    if (middle > below) return middle
  }
  return sorted.length ? sorted[sorted.length - 1].zIndex + layerGap : 0
}
