import { repositoryLabel } from './canvas-document'
import { useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode, type Ref } from 'react'
import { CanvasConnectionLabel } from './canvas-connection-label'
import { objectEdgeToward, cardPosition, connectionBetween, connectionKey, defaultCardSize, type CanvasCard, type CardSize, type Connection, type ConnectionEndpoints, type Point } from './canvas-layout'
import { fitCards, initialView, maxScale, minScale, readCanvasView, saveCanvasView, zoomCanvasView } from './canvas-view'
import { animateDocument, phoneEditorQuery } from './document-motion'

const canvasCoordinateLimit = 1_000_000
function canvasCoordinate(value: number) {
  return Math.max(-canvasCoordinateLimit, Math.min(canvasCoordinateLimit, Math.round(value)))
}

export type CanvasViewportHandle = {
  getCreationViewport: () => (Point & CardSize) | undefined
}

type Gesture = { pointerId: number } & (
  | { kind: 'pan'; point: Point; moved: boolean }
  | { kind: 'move'; id: string; version: string; start: Point; origin: Point; moved: boolean }
  | { kind: 'connect'; id: string }
)

export function CanvasViewport({ ref, userId, viewKey, documents, connections, canEdit, busy, onMove, onConnectionChange,
  onConnectionLabel, openId, revealId, onOpen, onClose, closing, onClosed, emptyAction, children }: {
  ref: Ref<CanvasViewportHandle>
  userId: string
  viewKey: string
  documents: CanvasCard[]
  connections: Connection[]
  canEdit: boolean
  busy: boolean
  onMove: (id: string, point: Point, version: string) => Promise<boolean>
  onConnectionChange: (...args: [ConnectionEndpoints, false] | [Connection, true]) => Promise<boolean>
  onConnectionLabel: (connection: Connection, label: string, version: string) => Promise<boolean>
  openId: string | null
  revealId: string | null
  onOpen: (id: string) => void
  onClose: () => void
  closing: boolean
  onClosed: () => void
  emptyAction?: ReactNode
  children?: ReactNode
}) {
  const viewport = useRef<HTMLElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const cards = useRef(new Map<string, HTMLButtonElement>())
  const pointer = useRef<Gesture | null>(null)
  const [cardSizes, setCardSizes] = useState(new Map<string, CardSize>())
  const [storedView, setView] = useState(() => readCanvasView(viewKey))
  const view = storedView ?? initialView
  const backgroundKey = `docenv.canvas-background:${userId}`
  const [background, setBackground] = useState(() => {
    try {
      const value = localStorage.getItem(backgroundKey)
      if (value === 'dots' || value === 'none') return value
    } catch { /* Storage may be disabled. */ }
    return 'grid'
  })
  const [panning, setPanning] = useState(false)
  const [selected, setSelected] = useState<string | null>(null)
  const [selectedLine, setSelectedLine] = useState<string | null>(null)
  const [dragged, setDragged] = useState<{ id: string; point: Point } | null>(null)
  const [wire, setWire] = useState<{ id: string; point: Point; targetId?: string } | null>(null)
  const [connectFrom, setConnectFrom] = useState<string | null>(null)
  const presentedDocument = useRef<string | null>(null)
  const placed = new Map(documents.map((card, index) => [card.id, {
    title: card.title, version: card.version,
    size: cardSizes.get(card.id) ?? defaultCardSize,
    point: dragged?.id === card.id ? dragged.point : cardPosition(card, index),
  }]))

  useImperativeHandle(ref, () => ({
    getCreationViewport() {
      const element = viewport.current
      if (!element?.clientWidth || !element.clientHeight) return
      return {
        x: canvasCoordinate(-view.x / view.scale),
        y: canvasCoordinate(-view.y / view.scale),
        width: Math.max(1, Math.min(canvasCoordinateLimit * 4, Math.round(element.clientWidth / view.scale))),
        height: Math.max(1, Math.min(canvasCoordinateLimit * 4, Math.round(element.clientHeight / view.scale))),
      }
    },
  }), [view])

  const lines = connections.flatMap((connection) => {
    const from = placed.get(connection.firstId)
    const to = placed.get(connection.secondId)
    if (!from || !to) return []
    const start = objectEdgeToward(from, to.point)
    const end = objectEdgeToward(to, from.point)
    return [{ connection, from, to, start, end }]
  })

  useLayoutEffect(() => {
    function measureCards() {
      const next = new Map<string, CardSize>()
      for (const [id, button] of cards.current) {
        next.set(id, { width: button.offsetWidth, height: button.offsetHeight })
      }
      setCardSizes((previous) => previous.size === next.size && [...next].every(([id, size]) =>
        previous.get(id)?.width === size.width && previous.get(id)?.height === size.height) ? previous : next)
    }

    const observer = new ResizeObserver(measureCards)
    for (const button of cards.current.values()) observer.observe(button)
    measureCards()
    return () => observer.disconnect()
  }, [documents])

  function fitToView() {
    const element = viewport.current
    if (!element) return
    const bounds = [...placed].map(([id, card]) => {
      const button = cards.current.get(id)
      return button ? { point: card.point, size: { width: button.offsetWidth, height: button.offsetHeight } } : card
    })
    setView(fitCards(bounds, { width: element.clientWidth, height: element.clientHeight }))
  }

  useLayoutEffect(() => {
    if (!storedView && placed.size) fitToView()
  })

  useEffect(() => {
    if (storedView && !panning) saveCanvasView(viewKey, storedView)
  }, [viewKey, storedView, panning])

  useEffect(() => {
    const element = viewport.current
    if (!element) return

    const onWheel = (event: WheelEvent) => {
      if (!(event.target instanceof Node) || panel.current?.contains(event.target)) return
      if (openId) {
        if (event.ctrlKey) {
          event.preventDefault()
          if (event.deltaY > 0 && !window.matchMedia(phoneEditorQuery).matches && !panel.current?.querySelector('[data-full-screen]')) onClose()
        }
        return
      }
      event.preventDefault()
      const bounds = element.getBoundingClientRect()
      const factor = Math.exp(-event.deltaY * (event.deltaMode === 1 ? 0.032 : 0.002))
      const x = event.clientX - bounds.left - bounds.width / 2
      const y = event.clientY - bounds.top - bounds.height / 2
      setView((current) => zoomCanvasView(current ?? initialView, factor, { x, y }))
    }

    element.addEventListener('wheel', onWheel, { passive: false })
    return () => element.removeEventListener('wheel', onWheel)
  }, [openId, onClose])

  useLayoutEffect(() => {
    const previous = presentedDocument.current
    if (!openId) {
      presentedDocument.current = null
      if (previous) cards.current.get(previous)?.focus({ preventScroll: true })
      return
    }

    const source = cards.current.get(openId)
    const target = panel.current?.firstElementChild
    if (!target) {
      if (closing) onClosed()
      return
    }
    const card = source?.getBoundingClientRect()
    const bounds = viewport.current?.getBoundingClientRect()
    const visibleCard = card && bounds && card.right > bounds.left && card.left < bounds.right &&
      card.bottom > bounds.top && card.top < bounds.bottom ? card : undefined

    if (!closing && previous !== openId && revealId === openId && card && bounds &&
      (card.left < bounds.left || card.top < bounds.top || card.right > bounds.right || card.bottom > bounds.bottom)) {
      const dx = bounds.left + bounds.width / 2 - (card.left + card.width / 2)
      const dy = bounds.top + bounds.height / 2 - (card.top + card.height / 2)
      if (Math.abs(dx) > 1 || Math.abs(dy) > 1) {
        setView({ ...view, x: view.x + dx, y: view.y + dy })
        return
      }
    }
    presentedDocument.current = openId
    if (closing) {
      const animation = animateDocument(target, 'close', visibleCard)
      void animation.finished.then(onClosed, () => {})
      return () => animation.cancel()
    }
    if (previous !== openId) animateDocument(target, 'open', visibleCard)
  }, [openId, revealId, closing, onClosed, view])

  function selectLine(key: string) {
    setSelectedLine(key)
    setSelected(null)
    setConnectFrom(null)
  }

  function screenPoint(event: PointerEvent): Point {
    return { x: event.clientX, y: event.clientY }
  }

  function worldPoint(event: PointerEvent<HTMLDivElement>): Point {
    const bounds = event.currentTarget.getBoundingClientRect()
    return {
      x: (event.clientX - bounds.left - bounds.width / 2 - view.x) / view.scale,
      y: (event.clientY - bounds.top - bounds.height / 2 - view.y) / view.scale,
    }
  }

  function startGesture(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0 || pointer.current || closing) return
    const target = event.target as Element
    const handle = target.closest<HTMLElement>('[data-connect-id]')
    const button = target.closest<HTMLElement>('[data-document-id]')
    const position = button?.dataset.documentId && placed.get(button.dataset.documentId)
    const connectId = handle?.dataset.connectId
    if (connectId && canEdit && !busy && !openId) {
      pointer.current = { kind: 'connect', pointerId: event.pointerId, id: connectId }
      event.currentTarget.setPointerCapture(event.pointerId)
      setWire({ id: connectId, point: worldPoint(event) })
      return
    }
    if (position && button?.dataset.documentId && canEdit && !busy && !connectFrom && !openId) {
      pointer.current = { kind: 'move', pointerId: event.pointerId, id: button.dataset.documentId, version: position.version,
        start: screenPoint(event), origin: position.point, moved: false }
      return
    }
    if (target.closest('button, [data-connection]')) return
    event.currentTarget.setPointerCapture(event.pointerId)
    pointer.current = { kind: 'pan', pointerId: event.pointerId, point: screenPoint(event), moved: false }
    setSelected(null)
    setSelectedLine(null)
    setConnectFrom(null)
  }

  function connectionTarget(event: PointerEvent, source: string) {
    const id = document.elementFromPoint(event.clientX, event.clientY)
      ?.closest<HTMLElement>('[data-document-id]')?.dataset.documentId
    if (!canEdit || busy || openId || !id || id === source || !placed.has(id)) return
    const key = connectionKey(connectionBetween(source, id))
    if (!connections.some((connection) => connectionKey(connection) === key)) return id
  }

  function moveGesture(event: PointerEvent<HTMLDivElement>) {
    const gesture = pointer.current
    if (gesture?.pointerId !== event.pointerId) return
    if (gesture.kind === 'connect') {
      setWire({ id: gesture.id, point: worldPoint(event), targetId: connectionTarget(event, gesture.id) })
    } else if (gesture.kind === 'move') {
      const dx = event.clientX - gesture.start.x
      const dy = event.clientY - gesture.start.y
      if (!gesture.moved && Math.hypot(dx, dy) < 4) return
      if (!gesture.moved) {
        gesture.moved = true
        event.currentTarget.setPointerCapture(event.pointerId)
        setSelected(gesture.id)
        setSelectedLine(null)
      }
      setDragged({ id: gesture.id, point: movedPosition(gesture, event) })
    } else {
      const dx = event.clientX - gesture.point.x
      const dy = event.clientY - gesture.point.y
      if (!gesture.moved) {
        if (Math.hypot(dx, dy) < 4) return
        gesture.moved = true
        setPanning(true)
      }
      gesture.point = screenPoint(event)
      setView((previous) => {
        const current = previous ?? initialView
        return { ...current, x: current.x + dx, y: current.y + dy }
      })
    }
  }

  function movedPosition(gesture: Extract<Gesture, { kind: 'move' }>, event: PointerEvent): Point {
    return {
      x: canvasCoordinate(gesture.origin.x + (event.clientX - gesture.start.x) / view.scale),
      y: canvasCoordinate(gesture.origin.y + (event.clientY - gesture.start.y) / view.scale),
    }
  }

  function finishGesture(event: PointerEvent<HTMLDivElement>) {
    const gesture = pointer.current
    if (gesture?.pointerId !== event.pointerId) return
    pointer.current = null
    setPanning(false)
    setWire(null)
    if (gesture.kind === 'move' && gesture.moved) {
      const point = movedPosition(gesture, event)
      setDragged({ id: gesture.id, point })
      void onMove(gesture.id, point, gesture.version).finally(() => setDragged(null))
    }
    if (gesture.kind === 'connect') {
      const destination = connectionTarget(event, gesture.id)
      if (destination) void onConnectionChange(connectionBetween(gesture.id, destination), false)
    }
    if (gesture.kind === 'pan' && !gesture.moved && openId && !panel.current?.querySelector('[data-full-screen]')) {
      const target = document.elementFromPoint(event.clientX, event.clientY)
      if (event.currentTarget.contains(target)) onClose()
    }
  }

  function cancelGesture(event: PointerEvent<HTMLDivElement>) {
    if (pointer.current?.pointerId !== event.pointerId) return
    pointer.current = null
    setPanning(false)
    setDragged(null)
    setWire(null)
  }

  const pendingStart = wire && placed.get(wire.id)
  const pendingTarget = wire?.targetId ? placed.get(wire.targetId) : undefined
  const pendingEnd = pendingStart && pendingTarget ? objectEdgeToward(pendingTarget, pendingStart.point) : wire?.point

  function zoom(factor: number) {
    setView((current) => zoomCanvasView(current ?? initialView, factor, initialView))
  }

  const zoomPercent = view.scale < 0.01 ? '<1%' : `${Math.round(view.scale * 100)}%`

  return (
    <section ref={viewport} className="project-canvas" aria-label="Project canvas">
      <div className="canvas-surface" data-background={background} data-panning={panning}
        onPointerDown={startGesture} onPointerMove={moveGesture} onPointerUp={finishGesture}
        onPointerCancel={cancelGesture} onLostPointerCapture={(event) => {
          if (event.target === event.currentTarget) cancelGesture(event)
        }}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            if (pointer.current?.kind === 'connect') {
              const { pointerId } = pointer.current
              pointer.current = null
              setWire(null)
              if (event.currentTarget.hasPointerCapture(pointerId)) event.currentTarget.releasePointerCapture(pointerId)
            }
            setConnectFrom(null)
            setSelected(null)
            setSelectedLine(null)
          }
        }}>
        {documents.length === 0 && (
          <div className="canvas-empty">{emptyAction ?? 'No documents yet.'}</div>
        )}
        <div className="canvas-plane" inert={!!openId}
          style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})` }}>
          <svg className="canvas-connections" width="1" height="1" aria-label="Document connections">
            {lines.map(({ connection, from, to, start, end }) => {
              const key = connectionKey(connection)
              const line = { x1: start.x, y1: start.y, x2: end.x, y2: end.y }
              const active = selectedLine === key
              return (
                <g key={key} data-connection="" className="canvas-connection" data-selected={active} role="button" tabIndex={0}
                  aria-label={`Connection between ${from.title} and ${to.title}`} aria-pressed={active} onClick={() => selectLine(key)}
                  onKeyDown={(event) => {
                    if (event.key !== 'Enter' && event.key !== ' ') return
                    event.preventDefault()
                    selectLine(key)
                  }}>
                  <line {...line} className="canvas-connection-hit" />
                  <line {...line} className="canvas-connection-line" />
                </g>
              )
            })}
            {pendingStart && pendingEnd && <line className="canvas-connection-line canvas-connection-preview"
              data-snapped={!!pendingTarget} x1={pendingStart.point.x + pendingStart.size.width / 2} y1={pendingStart.point.y}
              x2={pendingEnd.x} y2={pendingEnd.y} />}
          </svg>
          <ul className="document-cards" role="list" aria-label="Document cards">
            {documents.map((card) => (
              <li key={card.id} style={{ left: placed.get(card.id)?.point.x, top: placed.get(card.id)?.point.y }}>
                <button type="button" ref={(element) => {
                  if (element) cards.current.set(card.id, element)
                  else cards.current.delete(card.id)
                }} className="canvas-card" data-selected={selected === card.id || openId === card.id}
                  data-connect-target={wire?.targetId === card.id || undefined}
                  data-document-id={card.id} data-movable={canEdit} aria-expanded={openId === card.id}
                  aria-label={card.title} aria-description={card.preview || undefined} title={card.repository ? card.repository.path : 'Double-click to open'}
                  onKeyDown={(event) => {
                    if (event.key !== ' ' || connectFrom) return
                    event.preventDefault()
                    setSelected(card.id)
                    setSelectedLine(null)
                  }}
                  onClick={(event) => {
                    setSelectedLine(null)
                    if (connectFrom) {
                      if (!busy && connectFrom !== card.id) void onConnectionChange(connectionBetween(connectFrom, card.id), false)
                      setConnectFrom(null)
                      return
                    }
                    const tapped = event.nativeEvent instanceof PointerEvent && event.nativeEvent.pointerType === 'touch'
                    if (event.detail === 0 || (tapped && selected === card.id)) {
                      onOpen(card.id)
                    } else {
                      setSelected(card.id)
                    }
                  }}
                  onDoubleClick={() => onOpen(card.id)}>
                  <span className="canvas-card-icon" aria-hidden="true" />
                  <span className="canvas-card-text">
                    <span className="canvas-card-title">{card.title}</span>
                    {card.repository && <small className="repository-label">{repositoryLabel(card.repository)}</small>}
                    {card.preview && <span className="canvas-card-preview">{card.preview}</span>}
                  </span>
                </button>
                {canEdit && selected === card.id && !openId && (
                  <button className="canvas-handle" type="button" data-connect-id={card.id} disabled={busy}
                    aria-label={`Connect ${card.title}`} aria-pressed={connectFrom === card.id}
                    onClick={(event) => { if (event.detail === 0) setConnectFrom((current) => current === card.id ? null : card.id) }} />
                )}
              </li>
            ))}
          </ul>
        </div>
        {!openId && !wire && lines.map(({ connection, start, end }) => {
          const key = connectionKey(connection)
          const active = selectedLine === key
          const related = selected === connection.firstId || selected === connection.secondId
          if (!active && (!related || !connection.label)) return null
          const x = view.x + (start.x + end.x) * view.scale / 2
          const y = view.y + (start.y + end.y) * view.scale / 2
          return <CanvasConnectionLabel key={connection.id} version={connection.version} label={connection.label} active={active} canEdit={canEdit}
            busy={busy} style={{ left: `calc(50% + ${x}px)`, top: `calc(50% + ${y}px)` }}
            onSelect={() => selectLine(key)} onSave={(label, version) => onConnectionLabel(connection, label, version)}
            onRemove={() => {
              void onConnectionChange(connection, true).then((saved) => {
                if (saved) setSelectedLine((current) => current === key ? null : current)
              })
            }} />
        })}
      </div>
      <div className="canvas-tools" role="group" aria-label="Canvas controls" inert={closing}>
        <select aria-label="Canvas background" title="Canvas background" value={background}
          onChange={(event) => {
            const value = event.currentTarget.value
            setBackground(value)
            try { localStorage.setItem(backgroundKey, value) } catch { /* Keep the in-memory choice. */ }
          }}>
          <option value="grid">Grid</option>
          <option value="dots">Dots</option>
          <option value="none">None</option>
        </select>
        <button type="button" aria-label="Zoom canvas out" title="Zoom out" disabled={view.scale <= minScale} onClick={() => zoom(0.8)}>−</button>
        <button className="canvas-reset" type="button" aria-label={`Reset canvas view, ${zoomPercent}`}
          title="Reset canvas view" onClick={() => setView(initialView)}>
          {zoomPercent}
        </button>
        <button type="button" aria-label="Zoom canvas in" title="Zoom in" disabled={view.scale >= maxScale} onClick={() => zoom(1.25)}>+</button>
        <button className="canvas-fit" type="button" aria-label="Fit to view" title="Fit to view"
          disabled={!documents.length} onClick={fitToView}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5" />
          </svg>
        </button>
      </div>
      <div ref={panel} inert={closing}>{children}</div>
    </section>
  )
}
