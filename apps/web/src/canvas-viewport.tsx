import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react'
import type { DocumentCard } from './canvas-document'

const initialView = { x: 0, y: 0, scale: 1 }
const minScale = 0.35
const maxScale = 2.5
const columns = [0, 1, -1]

function cardPosition(index: number) {
  const row = Math.floor(index / columns.length)
  return { left: 270 * columns[index % columns.length], top: 142 * row }
}

export function CanvasViewport({ documents, openId, onOpen, onClose, children }: {
  documents: DocumentCard[]
  openId: string | null
  onOpen: (id: string) => void
  onClose: () => void
  children?: ReactNode
}) {
  const viewport = useRef<HTMLElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const cards = useRef(new Map<string, HTMLButtonElement>())
  const pointer = useRef<{ id: number; x: number; y: number } | null>(null)
  const [view, setView] = useState(initialView)
  const [panning, setPanning] = useState(false)
  const [selected, setSelected] = useState<string | null>(null)
  const presentedDocument = useRef<string | null>(null)

  useEffect(() => {
    const element = viewport.current
    if (!element) return

    const onWheel = (event: WheelEvent) => {
      if (!(event.target instanceof Node) || panel.current?.contains(event.target)) return
      if (openId) {
        if (event.ctrlKey) {
          event.preventDefault()
          if (event.deltaY > 0 && !panel.current?.querySelector('[data-full-screen]')) onClose()
        }
        return
      }
      event.preventDefault()
      const bounds = element.getBoundingClientRect()
      const factor = Math.exp(-event.deltaY * (event.deltaMode === 1 ? 0.032 : 0.002))
      const x = event.clientX - bounds.left - bounds.width / 2
      const y = event.clientY - bounds.top - bounds.height / 2
      setView((current) => {
        const scale = Math.max(minScale, Math.min(maxScale, current.scale * factor))
        const ratio = scale / current.scale
        return { scale, x: x - (x - current.x) * ratio, y: y - (y - current.y) * ratio }
      })
    }

    element.addEventListener('wheel', onWheel, { passive: false })
    return () => element.removeEventListener('wheel', onWheel)
  }, [openId, onClose])

  useLayoutEffect(() => {
    const previous = presentedDocument.current
    presentedDocument.current = openId
    if (!openId) {
      if (previous) cards.current.get(previous)?.focus({ preventScroll: true })
      return
    }

    const source = cards.current.get(openId)
    const target = panel.current?.firstElementChild
    if (!source || !target || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return

    const from = source.getBoundingClientRect()
    const to = target.getBoundingClientRect()
    const x = from.left + from.width / 2 - to.left - to.width / 2
    const y = from.top + from.height / 2 - to.top - to.height / 2
    const scale = Math.min(1, from.width / to.width)
    const animation = target.animate([
      { transform: `translate(${x}px, ${y}px) scale(${scale})`, opacity: 0.4 },
      { transform: 'none', opacity: 1 },
    ], { duration: 260, easing: 'cubic-bezier(.16, 1, .3, 1)' })
    return () => animation.cancel()
  }, [openId])

  function startPan(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0 || pointer.current || openId || (event.target as Element).closest('button')) return
    event.currentTarget.setPointerCapture(event.pointerId)
    pointer.current = { id: event.pointerId, x: event.clientX, y: event.clientY }
    setPanning(true)
    setSelected(null)
  }

  function movePan(event: PointerEvent<HTMLDivElement>) {
    const previous = pointer.current
    if (previous?.id !== event.pointerId) return
    const dx = event.clientX - previous.x
    const dy = event.clientY - previous.y
    pointer.current = { id: previous.id, x: event.clientX, y: event.clientY }
    setView((current) => ({ ...current, x: current.x + dx, y: current.y + dy }))
  }

  function stopPan(event: PointerEvent<HTMLDivElement>) {
    if (pointer.current?.id !== event.pointerId) return
    pointer.current = null
    setPanning(false)
  }

  function zoom(factor: number) {
    setView((current) => {
      const scale = Math.max(minScale, Math.min(maxScale, current.scale * factor))
      const ratio = scale / current.scale
      return { scale, x: current.x * ratio, y: current.y * ratio }
    })
  }

  return (
    <section ref={viewport} className="project-canvas" aria-label="Project canvas">
      <div className="canvas-surface" data-panning={panning}
        onPointerDown={startPan} onPointerMove={movePan} onLostPointerCapture={stopPan}
        style={{ backgroundSize: `${24 * view.scale}px ${24 * view.scale}px`, backgroundPosition: `calc(50% + ${view.x}px) calc(50% + ${view.y}px)` }}>
        {documents.length === 0 && <p className="canvas-empty">No documents yet.</p>}
        <ul className="document-cards" role="list" aria-label="Document cards" inert={!!openId}
          style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})` }}>
          {documents.map((card, index) => (
            <li key={card.id} style={cardPosition(index)}>
              <button type="button" ref={(element) => {
                if (element) cards.current.set(card.id, element)
                else cards.current.delete(card.id)
              }} className="canvas-card" data-selected={selected === card.id || openId === card.id}
                aria-expanded={openId === card.id} title="Double-click to open"
                onClick={(event) => {
                  if (event.detail === 0 || (event.nativeEvent instanceof PointerEvent && event.nativeEvent.pointerType === 'touch')) {
                    onOpen(card.id)
                  } else {
                    setSelected(card.id)
                  }
                }}
                onDoubleClick={() => onOpen(card.id)}>
                <span className="canvas-card-icon" aria-hidden="true" />
                <span className="canvas-card-title">{card.title}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
      {!openId && (
        <div className="canvas-tools" role="group" aria-label="Canvas zoom">
          <button type="button" aria-label="Zoom canvas out" disabled={view.scale <= minScale} onClick={() => zoom(0.8)}>−</button>
          <button type="button" aria-label={`Reset canvas view, ${Math.round(view.scale * 100)}%`} onClick={() => setView(initialView)}>
            {Math.round(view.scale * 100)}%
          </button>
          <button type="button" aria-label="Zoom canvas in" disabled={view.scale >= maxScale} onClick={() => zoom(1.25)}>+</button>
        </div>
      )}
      <div ref={panel}>{children}</div>
    </section>
  )
}
