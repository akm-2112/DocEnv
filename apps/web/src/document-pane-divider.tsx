import { useEffect, useRef, useState } from 'react'

const sizes = { outline: { initial: 18, min: 14, max: 24 }, diagrams: { initial: 34, min: 26, max: 40 } }

export function useDocumentPaneWidth(pane: keyof typeof sizes) {
  const key = `docenv.editor.pane.${pane}`
  const { initial, min, max } = sizes[pane]
  const [width, setWidth] = useState(() => {
    try {
      const saved = Number(localStorage.getItem(key))
      if (saved >= min && saved <= max) return saved
    } catch {}
    return initial
  })
  useEffect(() => {
    try { localStorage.setItem(key, String(width)) } catch {}
  }, [key, width])
  return [width, setWidth] as const
}

export function DocumentPaneDivider({ pane, width, onResize }: {
  pane: keyof typeof sizes
  width: number
  onResize: (width: number) => void
}) {
  const drag = useRef<{ x: number; width: number; bodyWidth: number } | null>(null)
  const { min, max } = sizes[pane]
  const direction = pane === 'outline' ? 1 : -1

  function resize(value: number) {
    onResize(Math.round(Math.max(min, Math.min(max, value))))
  }

  return <div className={`document-pane-divider document-pane-divider-${pane}`} role="separator" tabIndex={0}
    aria-label={pane === 'outline' ? 'Resize outline' : 'Resize diagrams'} aria-orientation="vertical"
    aria-valuemin={min} aria-valuemax={max} aria-valuenow={width} aria-valuetext={`${width}%`}
    onPointerDown={event => {
      if (event.button !== 0 || !event.currentTarget.parentElement) return
      const bodyWidth = event.currentTarget.parentElement.getBoundingClientRect().width
      drag.current = { x: event.clientX, width, bodyWidth }
      event.currentTarget.setPointerCapture(event.pointerId)
    }}
    onPointerMove={event => {
      if (!drag.current || !event.currentTarget.hasPointerCapture(event.pointerId)) return
      const { x, bodyWidth, width } = drag.current
      resize(width + (event.clientX - x) / bodyWidth * 100 * direction)
    }}
    onLostPointerCapture={() => { drag.current = null }}
    onDoubleClick={() => resize(sizes[pane].initial)}
    onKeyDown={event => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
      event.preventDefault()
      if (event.key === 'Home') resize(min)
      else if (event.key === 'End') resize(max)
      else resize(width + (event.key === 'ArrowRight' ? 2 : -2) * direction)
    }} />
}
