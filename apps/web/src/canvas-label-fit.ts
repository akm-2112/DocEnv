import type { Drawing } from './canvas-drawings'

// Measure at canvas scale using the same fonts, wrapping and shape padding as
// DrawingFace. Batch writes before reading heights, even for a group resize.
export function fitLabels(surface: HTMLElement | null, drawings: Drawing[], anchorBottom = false) {
  const plane = surface?.querySelector('.canvas-plane')
  if (!plane) return drawings
  const probes = document.createElement('div')
  probes.style.cssText = 'visibility:hidden;position:absolute;pointer-events:none'
  probes.setAttribute('aria-hidden', 'true')
  const labels = drawings.map(drawing => {
    if (!drawing.label || drawing.kind === 'frame') return
    const box = document.createElement('div')
    box.className = 'canvas-drawing'
    box.style.width = drawing.width + 'px'
    const face = document.createElement('div')
    face.className = 'drawing-face'
    face.dataset.kind = drawing.kind
    face.style.height = 'auto'
    face.style.fontSize = drawing.style.size + 'px'
    face.style.fontWeight = drawing.style.bold ? '700' : '400'
    const label = document.createElement('span')
    label.textContent = drawing.label
    face.append(label)
    box.append(face)
    probes.append(box)
    return label
  })
  if (!probes.childElementCount) return drawings
  plane.append(probes)
  try {
    return drawings.map((drawing, i) => {
      const label = labels[i]
      if (!label) return drawing
      const height = Math.min(4096, label.scrollHeight + 12)
      if (height <= drawing.height) return drawing
      const offset = Math.round((height - drawing.height) / 2)
      const y = Math.max(-1e6, Math.min(1e6, drawing.y + (anchorBottom ? -offset : offset)))
      return { ...drawing, height, y }
    })
  } finally {
    probes.remove()
  }
}
