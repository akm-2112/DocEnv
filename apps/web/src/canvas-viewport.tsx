import { DrawingFace, DrawingEditor, DrawingFormat, positionOf, type LabelResult } from './canvas-drawing'
import { defaultStyle, drawingTools, labelChange, textStyle, type Drawing, type DrawingKind, type DrawingStyle } from './canvas-drawings'
import { ArrowFormat, ArrowLine, type ArrowPatch } from './canvas-arrow'
import { arrowPoints, defaultArrow, isAttached, isCovered, linePath, middleOf, sameEnds, type Connection, type End, type Place } from './canvas-arrows'
import { useCanvasInteractions } from './use-canvas-interactions'
import { CanvasShortcuts } from './canvas-shortcuts'
import { CanvasAction } from './canvas-action'
import { layoutOf, lineChange, type Change, type HistoryDirection } from './canvas-history'
import { boundsOf, corners, type Box, type Item } from './canvas-transform'
import { repositoryLabel } from './canvas-document'
import { useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type ReactNode, type Ref } from 'react'
import { CanvasConnectionLabel } from './canvas-connection-label'
import { defaultCardSize, type CanvasCard, type CardSize, type Point } from './canvas-layout'
import { fitCards, initialView, maxScale, minScale, readCanvasView, saveCanvasView, zoomCanvasView } from './canvas-view'
import { animateDocument, phoneEditorQuery } from './document-motion'

const canvasCoordinateLimit = 1_000_000
function canvasCoordinate(value: number) {
  return Math.max(-canvasCoordinateLimit, Math.min(canvasCoordinateLimit, Math.round(value)))
}

export type CanvasViewportHandle = {
  getCreationViewport: () => (Point & CardSize) | undefined
}

export function CanvasViewport({ ref, userId, viewKey, documents, drawings, connections, canEdit, busy, onLayout, onHistory, canUndo, canRedo, onNotice,
  openId, revealId, onOpen, onClose, closing, onClosed, emptyAction, children }: {
  ref: Ref<CanvasViewportHandle>
  userId: string
  viewKey: string
  documents: CanvasCard[]
  drawings: Drawing[]
  connections: Connection[]
  canEdit: boolean
  busy: boolean
  onLayout: (change: Change) => Promise<boolean>
  onHistory: (direction: HistoryDirection) => void
  canUndo: boolean
  canRedo: boolean
  onNotice: (message: string) => void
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
  const lastTap = useRef<{ id: string; time: number } | null>(null)
  const presentedDocument = useRef<string | null>(null)
  const [editors, setEditors] = useState<Drawing[]>([])
  const editing = editors.length > 0
  const [styles, setStyles] = useState({ shape: defaultStyle, text: textStyle })
  const styleOf = (kind: DrawingKind) => kind === 'text' ? styles.text : styles.shape
  function newDrawing(kind: DrawingKind, box: Box, id: string): Drawing {
    const zIndex = drawings.reduce((top, item) => Math.max(item.zIndex, top), -1) + 1
    return { ...box, kind, id, version: '', label: '', style: styleOf(kind), zIndex }
  }
  async function createDrawing(kind: DrawingKind, box: Box) {
    const drawing = newDrawing(kind, box, crypto.randomUUID())
    if (kind === 'text') {
      openEditor(drawing)
      return
    }
    if (await onLayout({ kind: 'drawing', before: [], after: [drawing] })) return drawing.id
  }
  // Keep each editor open until its text is saved or discarded.
  function openEditor(drawing: Drawing) {
    setEditors(current => current.some(item => item.id === drawing.id) ? current : [...current, drawing])
  }
  function closeEditor(id: string) {
    setEditors(current => current.filter(item => item.id !== id))
  }
  async function saveLabel(opened: Drawing, label: string, height: number, replace: boolean, keyboard: boolean): Promise<LabelResult> {
    const change = labelChange(opened, drawings.find(item => item.id === opened.id), label, height, replace)
    if (typeof change === 'string') return change
    if (!await onLayout({ kind: 'drawing', before: change.before, after: [change.after] })) return 'failed'
    if (keyboard && !interactions.locked) interactions.selectCard(opened.id, false)
    return 'saved'
  }
  async function format(patch: Partial<DrawingStyle>) {
    const before = interactions.selectedDrawings
    const after = before.map(item => ({ ...item, style: { ...item.style, ...patch } }))
    if (!await onLayout({ kind: 'drawing', before, after })) return
    setStyles(current => {
      const result = { ...current }
      for (const item of after) result[item.kind === 'text' ? 'text' : 'shape'] = item.style
      return result
    })
  }

  const [arrow, setArrow] = useState(defaultArrow)
  const [labeling, setLabeling] = useState<string | null>(null)
  const [hoveredLine, setHoveredLine] = useState<string | null>(null)
  async function saveLine(line: Connection | undefined, first: End, second: End) {
    if (line && JSON.stringify([first, second]) === JSON.stringify([line.first, line.second])) return line.id
    const duplicate = sameEnds(connections, first, second, line?.id)
    if (duplicate) {
      onNotice('These items are already connected. Select their connection to change it.')
      return duplicate.id
    }
    const next = line ? { ...line, first, second } : { ...arrow, id: crypto.randomUUID(), version: '', first, second }
    if (await onLayout(lineChange(line ? [line] : [], [next]))) return next.id
  }
  async function formatLine(line: Connection, { style, ...patch }: ArrowPatch) {
    const next = { ...line, ...patch, style: { ...line.style, ...style } }
    if (await onLayout(lineChange([line], [next]))) setArrow(current => ({ ...current, route: next.route, style: next.style }))
  }

  const items: Item[] = documents.map(card => ({
    layout: layoutOf(card),
    size: card.width && card.height ? { width: card.width, height: card.height } : cardSizes.get(card.id) ?? defaultCardSize,
  }))
  for (const drawing of drawings) {
    items.push({ layout: layoutOf(drawing), size: drawing, drawing: true })
  }
  const ellipses = new Set(drawings.filter(item => item.kind === 'ellipse').map(item => item.id))
  const interactions = useCanvasInteractions({
    drawings, createDrawing, editDrawing: openEditor,
    items, view, setView, open: !!openId, closing, editable: canEdit && !busy && !openId,
    onLayout, onHistory, onOpen, fit: fitToView, saveLine, lines: connections,
    // Cards are painted above drawings.
    objects: [...items.slice(documents.length), ...items.slice(0, documents.length)].map(({ layout, size }) => ({
      id: layout.id, point: layout, size, ellipse: ellipses.has(layout.id) })),
    onClose: () => { if (!panel.current?.querySelector('[data-full-screen]')) onClose() },
  })
  const { hand, chooseTool, selected, selectCard, selectedLine, selectLine, setSelectedLine, connectFrom,
    setConnectFrom, lineDraft, panning, marquee, preview, zoom, additive, setAdditive } = interactions
  const { drawingTool, draftBox, locked, selectedDrawings } = interactions
  const live = new Map(preview.map(item => [item.id, item]))
  const displayed = items.map(item => {
    const layout = live.get(item.layout.id) ?? item.layout
    return { layout, size: layout.width && layout.height ? { width: layout.width, height: layout.height } : item.size }
  })
  const placed = new Map(displayed.map(({ layout, size }, index) => [layout.id, {
    title: documents[index]?.title ?? (drawings[index - documents.length].label || drawings[index - documents.length].kind),
    point: layout, size, ellipse: ellipses.has(layout.id),
  }]))
  const selection = displayed.filter(item => selected.has(item.layout.id))
  const box = selection.length ? boundsOf(selection) : null
  const screenX = (x: number) => `calc(50% + ${view.x + x * view.scale}px)`
  const screenY = (y: number) => `calc(50% + ${view.y + y * view.scale}px)`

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

  function place(end: End): (Place & { title: string }) | undefined {
    return isAttached(end) ? placed.get(end.id) : { point: end, title: 'an open end' }
  }
  function route(line: Pick<Connection, 'first' | 'second' | 'route'>) {
    const from = place(line.first), to = place(line.second)
    return from && to ? { from, to, points: arrowPoints(from, to, line.route) } : null
  }
  const lines = connections.flatMap(connection => {
    const moving = lineDraft?.line?.id === connection.id ? { ...connection, first: lineDraft.first, second: lineDraft.second } : connection
    const routed = route(moving)
    if (!routed) return []
    const open = !isAttached(moving.first) || !isAttached(moving.second)
    return [{ ...routed, connection: moving, front: open || isCovered(routed.points, drawings) }]
  })
  const activeLine = lines.find(line => line.connection.id === selectedLine)
  const newLine = lineDraft && !lineDraft.line ? route({ ...lineDraft, route: arrow.route }) : null

  function connect(id: string) {
    const from = connectFrom
    setConnectFrom(null)
    if (busy || !from || from === id) return
    void saveLine(undefined, { id: from }, { id }).then(saved => { if (saved) selectLine(saved) })
  }

  // Connections sit behind objects, except where a shape's fill would hide them.
  function renderLines(front: boolean) {
    return <svg className="canvas-connections" width="1" height="1" aria-label={front ? 'Open connections' : 'Connections'}>
      {lines.filter(line => line.front === front).map(({ connection, from, to, points }) => {
        const { id } = connection
        const active = selectedLine === id
        return (
          <g key={id} data-connection="" data-line-id={id} className="canvas-connection" data-selected={active}
            data-color={connection.style.color} role="button" tabIndex={0}
            aria-label={`Connection between ${from.title} and ${to.title}${connection.label ? `: ${connection.label}` : ''}`} aria-pressed={active}
            onClick={() => selectLine(id)} onDoubleClick={() => { if (canEdit && !busy) setLabeling(id) }}
            onPointerEnter={() => setHoveredLine(id)} onPointerLeave={() => setHoveredLine(null)}
            onKeyDown={(event) => {
              if (event.key !== 'Enter' && event.key !== ' ') return
              event.preventDefault()
              if (active && canEdit && event.key === 'Enter') setLabeling(id)
              else selectLine(id)
            }}>
            <ArrowLine points={points} line={connection} scale={view.scale} />
            <path d={linePath(points)} className="canvas-connection-hit" />
          </g>
        )
      })}
      {front && newLine && <g className="canvas-connection canvas-connection-preview" data-color={arrow.style.color}>
        <ArrowLine points={newLine.points} line={arrow} scale={view.scale} />
      </g>}
    </svg>
  }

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

  function fitToView(ids?: string[]) {
    const element = viewport.current
    if (!element) return
    const filter = ids && new Set(ids)
    if (filter && !filter.size) return
    const ends = filter ? [] : connections.flatMap(line => [line.first, line.second]).filter(end => !isAttached(end))
      .map(end => ({ point: end as Point, size: { width: 0, height: 0 } }))
    const bounds = [...placed].filter(([id]) => !filter || filter.has(id)).map(([id, card]) => {
      const button = cards.current.get(id)
      return button ? { point: card.point, size: { width: button.offsetWidth, height: button.offsetHeight } } : card
    })
    setView(fitCards([...bounds, ...ends], { width: element.clientWidth, height: element.clientHeight }))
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
      if (interactions.active()) return
      if (!event.ctrlKey && event.deltaMode === 0 && (event.deltaX || Math.abs(event.deltaY) < 60)) {
        setView(current => {
          const v = current ?? initialView
          return { ...v, x: v.x - event.deltaX, y: v.y - event.deltaY }
        })
        return
      }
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

  const zoomPercent = view.scale < 0.01 ? '<1%' : `${Math.round(view.scale * 100)}%`

  return (
    <section ref={viewport} className="project-canvas" aria-label="Project canvas">
      <div ref={interactions.surface} tabIndex={0} className="canvas-surface" data-background={background}
        data-drawing={!!drawingTool} data-hand={hand} data-panning={panning} {...interactions.events}>
        {!items.length && !connections.length && !drawingTool && !editing && (
          <div className="canvas-empty">{emptyAction ?? 'No documents yet.'}</div>
        )}
        <div className="canvas-plane" inert={!!openId}
          style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})` }}>
          {renderLines(false)}
          {drawings.map(drawing => {
            const layout = live.get(drawing.id)
            const shown = layout ? { ...drawing, x: layout.x, y: layout.y,
              width: layout.width ?? drawing.width, height: layout.height ?? drawing.height } : drawing
            return <button key={drawing.id} type="button" className="canvas-drawing" data-object-id={drawing.id}
              data-kind={drawing.kind} style={positionOf(shown)} aria-pressed={selected.has(drawing.id)}
              aria-label={drawing.label || drawing.kind} onKeyDown={event => {
                if (event.key !== ' ' || connectFrom) return
                event.preventDefault()
                if (!event.repeat && (!selected.has(drawing.id) || event.shiftKey || additive)) selectCard(drawing.id, event.shiftKey || additive)
              }} onClick={event => {
                if (drawingTool) return
                if (connectFrom) return connect(drawing.id)
                const touch = event.nativeEvent instanceof PointerEvent && event.nativeEvent.pointerType === 'touch'
                const twice = touch && lastTap.current?.id === drawing.id && event.timeStamp - lastTap.current.time < 400
                lastTap.current = touch ? { id: drawing.id, time: event.timeStamp } : null
                if (canEdit && !busy && !additive && !event.shiftKey && (twice || event.detail === 0)) openEditor(drawing)
                selectCard(drawing.id, additive || event.shiftKey)
              }}
              onDoubleClick={event => {
                if (canEdit && !busy && !drawingTool && !event.shiftKey && !additive) openEditor(drawing)
              }}>
              <DrawingFace drawing={shown} />
            </button>
          })}
          {renderLines(true)}
          {canEdit && !busy && !drawingTool && !hand && !openId && !editing && !lineDraft && selected.size === 1 && selectedDrawings.length === 1 && (
            <button className="canvas-handle" type="button" data-connect-id={selectedDrawings[0].id}
              style={{ left: selection[0].layout.x + selection[0].size.width / 2, top: selection[0].layout.y, right: 'auto', transform: 'translate(-50%, -50%)' }}
              aria-label={`Connect ${selectedDrawings[0].label || selectedDrawings[0].kind}`} aria-pressed={connectFrom === selectedDrawings[0].id}
              onClick={event => { if (event.detail === 0) setConnectFrom(current => current === selectedDrawings[0].id ? null : selectedDrawings[0].id) }} />
          )}
          {lineDraft && [lineDraft.first, lineDraft.second].map(end => {
            const target = isAttached(end) && placed.get(end.id)
            return target && <div key={end.id} className="canvas-connect-target" data-ellipse={target.ellipse}
              style={positionOf({ ...target.point, ...target.size })} />
          })}
          {drawingTool && drawingTool !== 'arrow' && draftBox && <div className="drawing-draft" style={positionOf(draftBox)}>
            <DrawingFace drawing={newDrawing(drawingTool, draftBox, '')} />
          </div>}
          {editors.map(drawing => <DrawingEditor key={drawing.id} drawing={drawing} close={() => closeEditor(drawing.id)}
            save={(...edit) => saveLabel(drawing, ...edit)} />)}
          <ul className="document-cards" role="list" aria-label="Document cards">
            {documents.map((card) => (
              <li key={card.id} style={{ left: placed.get(card.id)?.point.x, top: placed.get(card.id)?.point.y,
                width: placed.get(card.id)?.point.width ?? undefined }}>
                <button type="button" ref={(element) => {
                  if (element) cards.current.set(card.id, element)
                  else cards.current.delete(card.id)
                }} className="canvas-card" style={{ height: placed.get(card.id)?.point.height ?? undefined }} data-selected={selected.has(card.id) || openId === card.id}
                  data-object-id={card.id} data-document-id={card.id} data-movable={canEdit} aria-pressed={selected.has(card.id)} aria-expanded={openId === card.id}
                  aria-label={card.title} aria-description={card.preview || undefined} title={card.repository ? card.repository.path : 'Double-click to open'}
                  onKeyDown={(event) => {
                    if (event.key !== ' ' || connectFrom) return
                    event.preventDefault()
                    if (!event.repeat && (!selected.has(card.id) || event.shiftKey || additive)) selectCard(card.id, event.shiftKey || additive)
                  }}
                  onClick={(event) => {
                    setSelectedLine(null)
                    if (connectFrom) return connect(card.id)
                    const tapped = event.nativeEvent instanceof PointerEvent && event.nativeEvent.pointerType === 'touch'
                    const twice = tapped && lastTap.current?.id === card.id && event.timeStamp - lastTap.current.time < 400
                    lastTap.current = tapped ? { id: card.id, time: event.timeStamp } : null
                    if (!additive && !event.shiftKey && (event.detail === 0 || (twice && selected.has(card.id)))) {
                      lastTap.current = null
                      onOpen(card.id)
                    } else {
                      selectCard(card.id, event.shiftKey || additive)
                    }
                  }}
                  onDoubleClick={event => { if (!openId && !event.shiftKey && !additive) onOpen(card.id) }}>
                  <span className="canvas-card-icon" aria-hidden="true" />
                  <span className="canvas-card-text">
                    <span className="canvas-card-title">{card.title}</span>
                    {card.repository && <small className="repository-label">{repositoryLabel(card.repository)}</small>}
                    {card.preview && <span className="canvas-card-preview">{card.preview}</span>}
                  </span>
                </button>
                {canEdit && !drawingTool && selected.size === 1 && selected.has(card.id) && !openId && !hand && (
                  <button className="canvas-handle" type="button" data-connect-id={card.id} disabled={busy}
                    aria-label={`Connect ${card.title}`} aria-pressed={connectFrom === card.id}
                    onClick={(event) => { if (event.detail === 0) setConnectFrom((current) => current === card.id ? null : card.id) }} />
                )}
              </li>
            ))}
          </ul>
        </div>
        {marquee && <div className="canvas-marquee" style={{
          left: `calc(50% + ${Math.min(marquee.start.x, marquee.end.x)}px)`,
          top: `calc(50% + ${Math.min(marquee.start.y, marquee.end.y)}px)`,
          width: Math.abs(marquee.end.x - marquee.start.x), height: Math.abs(marquee.end.y - marquee.start.y),
        }} />}
        {box && !editing && !drawingTool && canEdit && !hand && !openId && !lineDraft && !marquee && (
          <div className="canvas-selection" style={{ left: screenX(box.x), top: screenY(box.y),
            width: box.width * view.scale, height: box.height * view.scale }}>
            {corners.map(corner => <span key={corner} data-resize={corner} />)}
          </div>
        )}
        {activeLine && canEdit && !hand && !openId && !drawingTool && !labeling && (['first', 'second'] as const).map((end, i) => {
          const at = activeLine.points[i && activeLine.points.length - 1]
          return <span key={end} className="canvas-line-end" data-line-end={end} data-attached={isAttached(activeLine.connection[end])}
            style={{ left: screenX(at.x), top: screenY(at.y) }} />
        })}
        {!openId && !lineDraft && lines.map(({ connection, points }) => {
          const { id, label } = connection
          const active = selectedLine === id
          const near = [connection.first, connection.second].some(end => isAttached(end) && selected.has(end.id))
          const shown = label && (view.scale >= 0.6 || active || near || hoveredLine === id)
          if (labeling !== id && !shown) return null
          const middle = middleOf(points)
          return <CanvasConnectionLabel key={id} label={label} active={active} editing={labeling === id} canEdit={canEdit}
            busy={busy} style={{ left: screenX(middle.x), top: screenY(middle.y) }}
            onSelect={() => selectLine(id)} onEdit={() => { if (!busy) setLabeling(id) }} onClose={() => setLabeling(null)}
            onSave={text => {
              const latest = connections.find(item => item.id === id)
              if (!latest) return Promise.resolve(false)
              if (text === (latest.label ?? '')) return Promise.resolve(true)
              return onLayout(lineChange([latest], [{ ...latest, label: text || null }]))
            }} />
        })}
      </div>
      {box && selectedDrawings.length > 0 && selectedDrawings.length === selection.length && canEdit &&
        !editing && !drawingTool && !hand && !openId && !marquee && !preview.length && !panning &&
        <DrawingFormat key={selectedDrawings.map(d => d.id).join('/')} drawings={selectedDrawings}
          anchor={{ x: view.x + (box.x + box.width / 2) * view.scale, y: view.y + (box.y + box.height / 2) * view.scale,
            width: box.width * view.scale, height: box.height * view.scale }}
          busy={busy} apply={format} edit={() => openEditor(selectedDrawings[0])} remove={interactions.removeDrawings} />}
      {activeLine && canEdit && !drawingTool && !hand && !openId && !labeling && !lineDraft && !panning && (() => {
        const xs = activeLine.points.map(point => point.x), ys = activeLine.points.map(point => point.y)
        const top = Math.min(...ys), bottom = Math.max(...ys)
        // Leave room for a label above a flat line.
        return <ArrowFormat key={activeLine.connection.id} line={activeLine.connection} busy={busy}
          anchor={{ x: view.x + (Math.min(...xs) + Math.max(...xs)) / 2 * view.scale, y: view.y + (top + bottom) / 2 * view.scale,
            width: 0, height: Math.max(84, (bottom - top) * view.scale) }}
          apply={patch => void formatLine(activeLine.connection, patch)}
          editLabel={() => setLabeling(activeLine.connection.id)} remove={interactions.removeLine} />
      })()}
      {!openId && <div className="canvas-mode-bar" role="group" aria-label="Canvas interaction tools">
        <CanvasAction icon="pointer" label="Select (V)" aria-pressed={!hand && !additive && !drawingTool} onClick={() => chooseTool(false)} />
        <CanvasAction icon="hand" label="Hand (H)" aria-pressed={hand} onClick={() => chooseTool(true)} />
        <CanvasAction icon="multi" label="Toggle multiple selection" aria-pressed={additive}
          onClick={() => { chooseTool(false); setAdditive(!additive) }} />
        {canEdit && <>
          <span className="tool-divider" />
          {drawingTools.map((kind, i) => <CanvasAction key={kind} icon={kind}
            label={['Rectangle (R)', 'Ellipse (O)', 'Text (T)'][i]} aria-pressed={drawingTool === kind}
            data-locked={drawingTool === kind && locked || undefined}
            onClick={() => chooseTool(false, kind)} onDoubleClick={() => chooseTool(false, kind, true)} />)}
          <CanvasAction icon="arrow" label="Arrow (A)" aria-pressed={drawingTool === 'arrow'} data-locked={drawingTool === 'arrow' && locked || undefined}
            onClick={() => chooseTool(false, 'arrow')} onDoubleClick={() => chooseTool(false, 'arrow', true)} />
          <span className="tool-divider" />
          <CanvasAction icon="undo" label="Undo canvas action" disabled={busy || !canUndo} onClick={() => onHistory('undo')} />
          <CanvasAction icon="redo" label="Redo canvas action" disabled={busy || !canRedo} onClick={() => onHistory('redo')} />
        </>}
      </div>}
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
          disabled={!items.length && !connections.length} onClick={() => fitToView()}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5" />
          </svg>
        </button>
      </div>
      {interactions.shortcuts && <CanvasShortcuts canEdit={canEdit} onClose={() => interactions.setShortcuts(false)} />}
      <div ref={panel} inert={closing}>{children}</div>
    </section>
  )
}
