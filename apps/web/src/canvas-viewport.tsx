import { fitLabels } from './canvas-label-fit'
import { DrawingFace, DrawingEditor, DrawingFormat, SelectionActions, positionOf, type LabelResult } from './canvas-drawing'
import { defaultStyle, drawingTools, frameStyle, labelChange, textStyle, type Drawing, type DrawingKind, type DrawingStyle } from './canvas-drawings'
import './canvas-frame.css'
import { carryEnds, contentsOf, frameAround, frameAt } from './canvas-frames'
import { ArrowFormat, ArrowLine, type ArrowPatch } from './canvas-arrow'
import { arrowPoints, defaultArrow, isAttached, isCovered, linePath, middleOf, sameEnds, type Connection, type End, type Place } from './canvas-arrows'
import { useCanvasInteractions } from './use-canvas-interactions'
import { arrange, byLayer, newLayer, type ArrangeStep, type Layer } from './canvas-stack'
import type { SnapSettings } from './canvas-snap'
import { copyBounds, copyOf, isEmpty, pasteOf, type Copied } from './canvas-copy'
import { CanvasMenu } from './canvas-menu'
import { Menu } from './menu'
import { TrashConfirmation } from './project-trash'
import { CanvasShortcuts } from './canvas-shortcuts'
import { CanvasAction } from './canvas-action'
import { layoutOf, lineChange, type Layout, type Change, type HistoryDirection } from './canvas-history'
import { boundsOf, corners, type Box, type Item } from './canvas-transform'
import { repositoryLabel } from './canvas-document'
import { useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type MouseEvent, type ReactNode, type Ref, type SetStateAction } from 'react'
import { CanvasConnectionLabel } from './canvas-connection-label'
import { defaultCardSize, type CanvasCard, type CardSize, type Point } from './canvas-layout'
import { fitCards, initialView, maxScale, minScale, readCanvasView, saveCanvasView, viewBetween, zoomCanvasView, type CanvasView } from './canvas-view'
import { animateDocument, phoneEditorQuery } from './document-motion'

const canvasCoordinateLimit = 1_000_000
function canvasCoordinate(value: number) {
  return Math.max(-canvasCoordinateLimit, Math.min(canvasCoordinateLimit, Math.round(value)))
}

export type CanvasViewportHandle = {
  getCreationViewport: () => (Point & CardSize) | undefined
  locate: (id: string) => void
}

export function CanvasViewport({ ref, userId, viewKey, documents, drawings, connections, canEdit, busy, offline, onLayout, onHistory, canUndo, canRedo, onTrash, onNotice, hintedId, onHover, onCreateDocument,
  openId, revealId, onOpen, onClose, closing, onClosed, emptyAction, children }: {
  ref: Ref<CanvasViewportHandle>
  userId: string
  viewKey: string
  documents: CanvasCard[]
  drawings: Drawing[]
  connections: Connection[]
  canEdit: boolean
  busy: boolean
  offline: boolean
  onTrash: (ids: string[]) => Promise<boolean>
  // Label editors keep their own text and retry.
  onLayout: (change: Change, ownRetry?: boolean) => Promise<boolean>
  onHistory: (direction: HistoryDirection) => void
  canUndo: boolean
  canRedo: boolean
  onNotice: (message: string) => void
  hintedId: string | null
  onHover: (id: string | null) => void
  onCreateDocument: (at: Point) => void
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
  const [storedView, setStoredView] = useState(() => readCanvasView(viewKey))
  const view = storedView ?? initialView
  const gliding = useRef(0)
  useEffect(() => () => cancelAnimationFrame(gliding.current), [])
  // Any direct change, such as a wheel or a drag, takes over from an animation.
  function setView(next: SetStateAction<CanvasView | null>) {
    cancelAnimationFrame(gliding.current)
    setStoredView(next)
  }
  function glideTo(target: CanvasView) {
    if (!storedView || matchMedia('(prefers-reduced-motion: reduce)').matches) return setView(target)
    cancelAnimationFrame(gliding.current)
    const start = performance.now()
    const step = (now: number) => {
      const progress = Math.min(1, Math.max(0, now - start) / 240)
      setStoredView(viewBetween(view, target, 1 - (1 - progress) ** 3))
      if (progress < 1) gliding.current = requestAnimationFrame(step)
    }
    gliding.current = requestAnimationFrame(step)
  }
  const backgroundKey = `docenv.canvas-background:${userId}`
  const [background, setBackground] = useState(() => {
    try {
      const value = localStorage.getItem(backgroundKey)
      if (value === 'dots' || value === 'none') return value
    } catch { /* Storage may be disabled. */ }
    return 'grid'
  })
  const snapKey = `docenv.canvas-snap:${userId}`
  const [snap, setSnap] = useState<SnapSettings>(() => {
    try {
      const saved: Partial<SnapSettings> = JSON.parse(localStorage.getItem(snapKey) ?? '{}')
      return { objects: saved.objects !== false, grid: saved.grid === true }
    } catch {
      return { objects: true, grid: false }
    }
  })
  function changeSnap(patch: Partial<SnapSettings>) {
    const next = { ...snap, ...patch }
    setSnap(next)
    try { localStorage.setItem(snapKey, JSON.stringify(next)) } catch { /* Keep the in-memory choice. */ }
  }
  const [collapsed, setCollapsed] = useState(false)
  const lastTap = useRef<{ id: string; time: number } | null>(null)
  const presentedDocument = useRef<string | null>(null)
  const [editors, setEditors] = useState<Drawing[]>([])
  const editing = editors.length > 0
  const [styles, setStyles] = useState({ shape: defaultStyle, text: textStyle, frame: frameStyle })
  const styleGroup = (kind: DrawingKind) => kind === 'text' || kind === 'frame' ? kind : 'shape'
  const [flash, setFlash] = useState<{ id: string } | null>(null)
  useEffect(() => {
    if (!flash) return
    const timer = setTimeout(() => setFlash(null), 1600)
    return () => clearTimeout(timer)
  }, [flash])
  function newDrawing(kind: DrawingKind, box: Box, id: string): Drawing {
    const style = styles[styleGroup(kind)]
    const filled = kind !== 'text' && kind !== 'frame' && style.fill !== 'transparent'
    const zIndex = newLayer(layersOf(kind === 'frame'), filled ? rectAround(box) : undefined)
    return { ...box, kind, id, version: '', label: '', style, zIndex,
      frameId: kind === 'frame' ? null : frameAt(box, items) }
  }
  const rectAround = ({ x, y, width, height }: Box) => ({ left: x - width / 2, right: x + width / 2, top: y - height / 2, bottom: y + height / 2 })
  // Frames stay behind connections. Everything else shares one order above them.
  function layersOf(frames: boolean): Layer[] {
    return items.flatMap(({ layout, size, frame }) => !!frame !== frames ? []
      : { id: layout.id, zIndex: layers.get(layout.id)!, rect: rectAround({ ...layout, ...size }) })
  }
  function arrangeSelection(step: ArrangeStep) {
    const moved = [true, false].flatMap(frames => arrange(layersOf(frames), interactions.selected, step))
    if (!moved.length) return
    if (moved.length > 1000) return onNotice('This canvas has too many items to reorder at once.')
    const layouts = new Map(items.map(item => [item.layout.id, item.layout]))
    void onLayout({ kind: 'layout', before: moved.map(({ id }) => ({ ...layouts.get(id)!, zIndex: layers.get(id) })),
      after: moved.map(({ id, zIndex }) => ({ ...layouts.get(id)!, zIndex })) })
  }
  // The copy stays in this tab, so it also works after opening another project.
  const copyKey = `docenv.canvas-copy:${userId}`
  const pasted = useRef(0)
  const [copied, setCopied] = useState<Copied | null>(() => {
    try { return JSON.parse(sessionStorage.getItem(copyKey) ?? 'null') } catch { return null }
  })
  function selectedCopy() {
    const copy = copyOf(drawings, connections, interactions.selected, interactions.selectedLine)
    const skipped = documents.some(card => interactions.selected.has(card.id) || (card.frameId !== null && interactions.selected.has(card.frameId)))
    if (skipped) onNotice('Only shapes, text, frames and their arrows are copied. Documents stay as they are.')
    else if (isEmpty(copy) && interactions.selectedLine) onNotice('An attached arrow is copied together with the items it connects.')
    return isEmpty(copy) ? null : { copy, skipped }
  }
  function copySelection() {
    const result = selectedCopy()
    if (!result) return null
    pasted.current = 0
    setCopied(result.copy)
    try { sessionStorage.setItem(copyKey, JSON.stringify(result.copy)) } catch { /* Keep the in-memory copy. */ }
    return result
  }
  function cutSelection() {
    // A document cannot be cut, so do not remove half of a selection.
    if (documents.some(card => interactions.selected.has(card.id))) {
      onNotice('Documents can’t be cut. Deselect them first.')
      return true
    }
    const result = copySelection()
    if (!result) return false
    if (result.copy.drawings.length) interactions.removeDrawings(result.copy.drawings)
    else interactions.removeLine()
    return true
  }
  async function insertCopy(copy: Copied, by: Point, notice?: string) {
    if (copy.drawings.length > 1000 || copy.lines.length > 1000) return onNotice('Copy fewer than 1,000 items at once.')
    const next = pasteOf(copy, by, { newId: () => crypto.randomUUID(), frameAt: at => frameAt(at, items),
      layers: { frames: newLayer(layersOf(true)), objects: newLayer(layersOf(false)) } })
    if (!await onLayout({ kind: 'drawing', before: [], after: next.drawings, lines: { before: [], after: next.lines } })) return
    const own = new Set(next.drawings.map(item => item.id))
    interactions.setSelectedLine(next.drawings.length ? null : next.lines[0].id)
    interactions.setSelection(next.drawings.filter(item => !item.frameId || !own.has(item.frameId)).map(item => item.id))
    if (notice) onNotice(notice)
  }
  function duplicateSelection() {
    const result = selectedCopy()
    if (result) void insertCopy(result.copy, { x: 24, y: 24 }, result.skipped ? 'Documents were not copied. Everything else was.' : undefined)
    return !!result
  }
  function pasteCopy(at?: Point) {
    if (!copied) return false
    const { left, top, right, bottom } = copyBounds(copied), element = viewport.current!
    const middle = at ?? { x: -view.x / view.scale, y: -view.y / view.scale }
    const step = 24 * ++pasted.current
    const near = !at && [[left, right, middle.x, element.clientWidth], [top, bottom, middle.y, element.clientHeight]].every(([from, to, center, size]) =>
      from + step < center + size / 2 / view.scale && to + step > center - size / 2 / view.scale)
    void insertCopy(copied, near ? { x: step, y: step } : { x: middle.x - (left + right) / 2, y: middle.y - (top + bottom) / 2 })
    return true
  }
  // Right-click, the context menu key or a long press.
  const [menu, setMenu] = useState<{ at: Point; world: Point } | null>(null)
  function openMenu(target: Element, at: Point) {
    interactions.stop()
    interactions.setConnectFrom(null)
    const id = target.closest<HTMLElement>('[data-object-id]')?.dataset.objectId
    const line = target.closest<SVGElement>('[data-line-id]')?.dataset.lineId
    if (id) { if (!interactions.selected.has(id)) interactions.selectCard(id, false) }
    else if (line) interactions.selectLine(line)
    else if (!target.closest('[data-resize], [data-connect-id]')) {
      interactions.setSelection([])
      interactions.setSelectedLine(null)
    }
    const element = viewport.current!
    setMenu({ at: { x: at.x + element.clientWidth / 2, y: at.y + element.clientHeight / 2 }, world: interactions.world(at) })
  }
  function closeMenu() {
    setMenu(null)
    interactions.surface.current?.focus({ preventScroll: true })
  }
  const [deleting, setDeleting] = useState<{ documents: CanvasCard[]; drawings: Drawing[]; synced: number } | null>(null)
  function deleteDocuments() {
    const cards = documents.filter(card => interactions.selected.has(card.id))
    // Git keeps its documents until their files are gone.
    const movable = cards.filter(card => !card.repository || card.repository.state === 'missing')
    if (!movable.length) {
      return onNotice(cards.length === 1 ? 'Git manages this document. Remove its file from Git first.' : 'Git manages these documents. Remove their files from Git first.')
    }
    setDeleting({ documents: movable, drawings: interactions.selectedDrawings, synced: cards.length - movable.length })
  }
  async function confirmDelete() {
    const target = deleting!, ids = target.documents.map(card => card.id)
    setDeleting(null)
    interactions.surface.current?.focus({ preventScroll: true })
    if (!await onTrash(ids)) return
    interactions.setSelection([])
    interactions.removeDrawings(target.drawings, new Set(ids))
  }
  async function copyLink(id: string) {
    try {
      await navigator.clipboard.writeText(`${location.origin}${location.pathname}?document=${encodeURIComponent(id)}`)
      return true
    } catch {
      onNotice('Couldn’t copy the link. Open the document and copy its address instead.')
      return false
    }
  }
  async function createDrawing(kind: DrawingKind, box: Box) {
    if (kind === 'frame') return createFrame(box, contentsOf(items, box))
    const drawing = newDrawing(kind, box, crypto.randomUUID())
    if (kind === 'text') {
      openEditor(drawing)
      return
    }
    if (await onLayout({ kind: 'drawing', before: [], after: [drawing] })) return drawing.id
  }
  async function createFrame(box: Box, contents: Layout[]) {
    const count = drawings.filter(item => item.kind === 'frame').length
    const frame = { ...newDrawing('frame', box, crypto.randomUUID()), label: `Frame ${count + 1}` }
    const moves = { before: contents, after: contents.map(item => ({ ...item, frameId: frame.id })) }
    if (!await onLayout({ kind: 'drawing', before: [], after: [frame], moves })) return
    openEditor(frame)
    return frame.id
  }
  function wrapSelection() {
    const contents = items.filter(item => !item.frame && interactions.selected.has(item.layout.id))
    if (!contents.length) return false
    const box = frameAround(boundsOf(contents))
    if (Math.max(box.width, box.height) > 20000) onNotice('These items are too far apart for one frame. Move them closer first.')
    else void createFrame(box, contents.map(item => item.layout)).then(id => { if (id) interactions.selectCard(id, false) })
    return true
  }
  // Keep each editor open until its text is saved or discarded.
  function openEditor(drawing: Drawing) {
    setEditors(current => current.some(item => item.id === drawing.id) ? current : [...current, drawing])
  }
  function closeEditor(id: string) {
    setEditors(current => current.filter(item => item.id !== id))
  }
  async function saveLabel(opened: Drawing, label: string, height: number, replace: boolean, keyboard: boolean): Promise<LabelResult> {
    // The frame around new text may be gone by the time it is saved.
    const framed = drawings.some(item => item.id === opened.frameId) ? opened : { ...opened, frameId: null }
    const change = labelChange(framed, drawings.find(item => item.id === opened.id), label, opened.kind === 'frame' ? 0 : height, replace)
    if (typeof change === 'string') return change
    const after = fitLabels(interactions.surface.current, [change.after])
    if (!await onLayout({ kind: 'drawing', before: change.before, after }, true)) return 'failed'
    if (keyboard && !interactions.locked) interactions.selectCard(opened.id, false)
    return 'saved'
  }
  async function format(patch: Partial<DrawingStyle>) {
    const before = interactions.selectedDrawings
    const styled = before.map(item => ({ ...item, style: { ...item.style, ...patch } }))
    const after = patch.size || patch.bold !== undefined ? fitLabels(interactions.surface.current, styled) : styled
    if (!await onLayout({ kind: 'drawing', before, after })) return
    setStyles(current => {
      const result = { ...current }
      for (const item of after) result[styleGroup(item.kind)] = item.style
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

  const layers = new Map([...documents, ...drawings].map(item => [item.id, item.zIndex]))
  const items: Item[] = documents.map(card => ({
    layout: layoutOf(card),
    size: card.width && card.height ? { width: card.width, height: card.height } : cardSizes.get(card.id) ?? defaultCardSize,
  }))
  for (const drawing of drawings) {
    items.push({ layout: layoutOf(drawing), size: drawing, drawing: true, frame: drawing.kind === 'frame' })
  }
  const ellipses = new Set(drawings.filter(item => item.kind === 'ellipse').map(item => item.id))
  const interactions = useCanvasInteractions({
    drawings, createDrawing, editDrawing: openEditor, wrapSelection, snap, arrange: arrangeSelection, createDocument: onCreateDocument, deleteDocuments,
    reset100: () => glideTo(initialView), onLongPress: openMenu,
    clipboard: { copy: () => !!copySelection(), cut: cutSelection, paste: () => pasteCopy(), duplicate: duplicateSelection },
    items, view, setView, open: !!openId, closing, editable: canEdit && !busy && !openId, canFinish: canEdit && !openId, canDraw: canEdit && !openId && !offline,
    onLayout, onHistory, onOpen, fit: fitToView, saveLine, lines: connections,
    // The last object is on top.
    objects: [...items.filter(item => item.frame), ...items.filter(item => !item.frame)
      .sort((a, b) => byLayer({ id: a.layout.id, zIndex: layers.get(a.layout.id)! }, { id: b.layout.id, zIndex: layers.get(b.layout.id)! }))].map(({ layout, size }) => ({
      id: layout.id, point: layout, size, ellipse: ellipses.has(layout.id) })),
    onClose: () => { if (!panel.current?.querySelector('[data-full-screen]')) onClose() },
  })
  const { hand, chooseTool, selected, selectCard, selectedLine, selectLine, setSelectedLine, connectFrom,
    setConnectFrom, lineDraft, panning, marquee, preview, zoom, additive, setAdditive } = interactions
  const { drawingTool, draftBox, locked, selectedDrawings, guides } = interactions
  const rank = new Map([...documents, ...drawings.filter(item => item.kind !== 'frame')].sort(byLayer).map((item, i) => [item.id, i + 1]))
  const shapes = drawings.filter(item => item.kind !== 'frame'), frames = drawings.filter(item => item.kind === 'frame')
  const joining = new Set(preview.flatMap(item => item.frameId && item.frameId !== items.find(i => i.layout.id === item.id)?.layout.frameId ? item.frameId : []))
  const live = new Map(preview.map(item => [item.id, item]))
  const displayed = items.map(item => {
    const layout = live.get(item.layout.id) ?? item.layout
    return { layout, frame: item.frame, size: layout.width && layout.height ? { width: layout.width, height: layout.height } : item.size }
  })
  const placed = new Map(displayed.map(({ layout, size }, index) => [layout.id, {
    title: documents[index]?.title ?? (drawings[index - documents.length].label || drawings[index - documents.length].kind),
    point: layout, size, ellipse: ellipses.has(layout.id),
  }]))
  const selection = displayed.filter(item => selected.has(item.layout.id))
  const box = selection.length ? boundsOf(selection) : null
  const chosenDocument = selection.length === 1 ? documents.find(card => card.id === selection[0].layout.id) ?? null : null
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
    locate(id) {
      const target = placed.get(id)
      const element = viewport.current
      if (!target || !element) return
      const frame = drawings.some(item => item.id === id)
      if (frame) fitToView([id])
      else {
        const scale = Math.max(view.scale, 0.8)
        glideTo({ scale, x: -target.point.x * scale, y: -target.point.y * scale })
      }
      setFlash({ id })
    },
  }))

  function place(end: End): (Place & { title: string }) | undefined {
    return isAttached(end) ? placed.get(end.id) : { point: end, title: 'an open end' }
  }
  function route(line: Pick<Connection, 'first' | 'second' | 'route'>) {
    const from = place(line.first), to = place(line.second)
    return from && to ? { from, to, points: arrowPoints(from, to, line.route) } : null
  }
  const carried = new Map(carryEnds(items, preview, connections).map(line => [line.id, line]))
  const lines = connections.flatMap(connection => {
    const moving = lineDraft?.line?.id === connection.id ? { ...connection, first: lineDraft.first, second: lineDraft.second } : carried.get(connection.id) ?? connection
    const routed = route(moving)
    if (!routed) return []
    const open = !isAttached(moving.first) || !isAttached(moving.second)
    return [{ ...routed, connection: moving, front: open || isCovered(routed.points, shapes) }]
  })
  const activeLine = lines.find(line => line.connection.id === selectedLine)
  const newLine = lineDraft && !lineDraft.line ? route({ ...lineDraft, route: arrow.route }) : null

  function connect(id: string) {
    const from = connectFrom
    setConnectFrom(null)
    if (busy || !from || from === id) return
    void saveLine(undefined, { id: from }, { id }).then(saved => { if (saved) selectLine(saved) })
  }

  function withLayout(drawing: Drawing): Drawing {
    const layout = live.get(drawing.id)
    return layout ? { ...drawing, x: layout.x, y: layout.y,
      width: layout.width ?? drawing.width, height: layout.height ?? drawing.height } : drawing
  }
  function clickDrawing(drawing: Drawing, event: MouseEvent) {
    if (drawingTool) return
    if (connectFrom) return connect(drawing.id)
    const touch = event.nativeEvent instanceof PointerEvent && event.nativeEvent.pointerType === 'touch'
    const twice = touch && lastTap.current?.id === drawing.id && event.timeStamp - lastTap.current.time < 400
    lastTap.current = touch ? { id: drawing.id, time: event.timeStamp } : null
    if (canEdit && !busy && !additive && !event.shiftKey && (twice || event.detail === 0)) openEditor(drawing)
    selectCard(drawing.id, additive || event.shiftKey)
  }
  function editOnDoubleClick(drawing: Drawing, event: MouseEvent) {
    if (canEdit && !busy && !drawingTool && !event.shiftKey && !additive) openEditor(drawing)
  }
  function drawingEvents(drawing: Drawing) {
    return {
      onKeyDown(event: KeyboardEvent) {
        if (event.key !== ' ' || connectFrom) return
        event.preventDefault()
        if (!event.repeat && (!selected.has(drawing.id) || event.shiftKey || additive)) selectCard(drawing.id, event.shiftKey || additive)
      },
      onClick: (event: MouseEvent) => clickDrawing(drawing, event),
      onDoubleClick: (event: MouseEvent) => editOnDoubleClick(drawing, event),
    }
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
    if (!bounds.length && !ends.length) return
    glideTo(fitCards([...bounds, ...ends], { width: element.clientWidth, height: element.clientHeight }))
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
    if (previous !== openId) animateDocument(target, 'open', previous ? undefined : visibleCard)
  }, [openId, revealId, closing, onClosed, view])

  const zoomPercent = view.scale < 0.01 ? '<1%' : `${Math.round(view.scale * 100)}%`
  const command = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl + '
  const viewOptions = (close: () => void) => <>
      <button type="button" disabled={!items.length && !connections.length} onClick={() => { close(); fitToView() }}>Fit to view<kbd>1</kbd></button>
      <button type="button" disabled={!selection.length} onClick={() => { close(); fitToView(selection.map(item => item.layout.id)) }}>Fit selection<kbd>2</kbd></button>
      <button type="button" onClick={() => { close(); glideTo(initialView) }}>Reset to 100%<kbd>0</kbd></button>
      <hr />
      {([['grid', 'Grid'], ['dots', 'Dots'], ['none', 'Plain']] as const).map(([value, name]) => <label key={value}>
        <input type="radio" name="canvas-background" checked={background === value} onChange={() => {
          setBackground(value)
          try { localStorage.setItem(backgroundKey, value) } catch { /* Keep the in-memory choice. */ }
        }} />{name} background
      </label>)}
      {canEdit && <>
        <hr />
        <label><input type="checkbox" checked={snap.objects} onChange={event => changeSnap({ objects: event.target.checked })} />Snap to items</label>
        <label><input type="checkbox" checked={snap.grid} onChange={event => changeSnap({ grid: event.target.checked })} />Snap to grid</label>
      </>}
  </>

  return (
    <section ref={viewport} className="project-canvas" aria-label="Project canvas">
      <div ref={interactions.surface} tabIndex={0} className="canvas-surface" data-background={background}
        data-drawing={!!drawingTool} data-hand={hand} data-panning={panning} {...interactions.events} onContextMenu={event => {
          if (openId || closing || editing || (event.target as Element).closest('textarea, input')) return
          event.preventDefault()
          if (drawingTool) chooseTool(false)
          // The keyboard key reports no position, so use the focused item.
          const target = event.target as Element, box = target.getBoundingClientRect()
          const keyboard = event.clientX === 0 && event.clientY === 0
          openMenu(target, interactions.local({ currentTarget: event.currentTarget,
            clientX: keyboard ? box.left + box.width / 2 : event.clientX, clientY: keyboard ? box.top + box.height / 2 : event.clientY }))
        }}>
        {!items.length && !connections.length && !drawingTool && !editing && (
          <div className="canvas-empty">{emptyAction ?? 'No documents yet.'}</div>
        )}
        <div className="canvas-plane" inert={!!openId}
          style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})`, '--inverse': 1 / view.scale } as CSSProperties}>
          {frames.map(frame => {
            const shown = withLayout(frame)
            return <div key={frame.id} className="canvas-frame" data-color={frame.style.color} data-drop={joining.has(frame.id)} style={positionOf(shown)}>
              {[0, 1, 2, 3].map(edge => <span key={edge} className="canvas-frame-edge" data-object-id={frame.id}
                onClick={event => clickDrawing(frame, event)} onDoubleClick={event => editOnDoubleClick(frame, event)} />)}
              <button type="button" className="canvas-frame-title" data-object-id={frame.id} title={frame.label} aria-pressed={selected.has(frame.id)}
                aria-label={`Frame: ${frame.label}`} {...drawingEvents(frame)}>{frame.label}</button>
            </div>
          })}
          {renderLines(false)}
          <div className="canvas-stack">
          {shapes.map(drawing => {
            const shown = withLayout(drawing)
            return <button key={drawing.id} type="button" className="canvas-drawing" data-object-id={drawing.id}
              data-kind={drawing.kind} style={{ ...positionOf(shown), zIndex: rank.get(drawing.id) }} aria-pressed={selected.has(drawing.id)}
              aria-label={drawing.label || drawing.kind} {...drawingEvents(drawing)}>
              <DrawingFace drawing={shown} />
            </button>
          })}
          <ul className="document-cards" role="list" aria-label="Document cards">
            {documents.map((card) => (
              <li key={card.id} style={{ zIndex: rank.get(card.id), left: placed.get(card.id)?.point.x, top: placed.get(card.id)?.point.y,
                width: placed.get(card.id)?.point.width ?? undefined }}>
                <button type="button" ref={(element) => {
                  if (element) cards.current.set(card.id, element)
                  else cards.current.delete(card.id)
                }} className="canvas-card" style={{ height: placed.get(card.id)?.point.height ?? undefined }} data-selected={selected.has(card.id) || openId === card.id}
                  data-object-id={card.id} data-document-id={card.id} data-movable={canEdit} aria-pressed={selected.has(card.id)} aria-expanded={openId === card.id}
                  onPointerEnter={() => onHover(card.id)} onPointerLeave={() => onHover(null)}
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
              </li>
            ))}
          </ul>
          </div>
          <div className="canvas-overlay">
          {renderLines(true)}
          {canEdit && !busy && !drawingTool && !hand && !openId && !editing && !lineDraft && selection.length === 1 && (
            <button className="canvas-handle" type="button" data-connect-id={selection[0].layout.id}
              style={{ left: selection[0].layout.x + selection[0].size.width / 2, top: selection[0].layout.y, right: 'auto', transform: 'translate(-50%, -50%)' }}
              aria-label={`Connect ${placed.get(selection[0].layout.id)!.title}`} aria-pressed={connectFrom === selection[0].layout.id}
              onClick={event => { if (event.detail === 0) setConnectFrom(connectFrom ? null : selection[0].layout.id) }} />
          )}
          {[flash?.id, hintedId].map((id, i) => {
            const target = id && placed.get(id)
            return target && <div key={i ? 'hint' : 'flash'} className="canvas-locate" data-flash={!i} style={positionOf({ ...target.point, ...target.size })} />
          })}
          {lineDraft && [lineDraft.first, lineDraft.second].map(end => {
            const target = isAttached(end) && placed.get(end.id)
            return target && <div key={end.id} className="canvas-connect-target" data-ellipse={target.ellipse}
              style={positionOf({ ...target.point, ...target.size })} />
          })}
          {drawingTool === 'document' && draftBox && <div className="canvas-card canvas-card-ghost" style={{ left: draftBox.x, top: draftBox.y }}>
            <span className="canvas-card-icon" aria-hidden="true" /><span className="canvas-card-title">Untitled</span>
          </div>}
          {drawingTool && drawingTool !== 'arrow' && drawingTool !== 'document' && draftBox && <div className="drawing-draft" style={positionOf(draftBox)}>
            <DrawingFace drawing={newDrawing(drawingTool, draftBox, '')} />
          </div>}
          {editors.map(drawing => <DrawingEditor key={drawing.id} drawing={drawing} close={() => closeEditor(drawing.id)}
            save={(...edit) => saveLabel(drawing, ...edit)} />)}
          </div>
        </div>
        {guides.map(({ axis, at, from, to }) => <div key={axis + at} className="canvas-guide" data-axis={axis} style={axis === 'x'
          ? { left: screenX(at), top: screenY(from), height: (to - from) * view.scale }
          : { top: screenY(at), left: screenX(from), width: (to - from) * view.scale }} />)}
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
              return onLayout(lineChange([latest], [{ ...latest, label: text || null }]), true)
            }} />
        })}
      </div>
      {box && selectedDrawings.length > 0 && selectedDrawings.length === selection.length && canEdit &&
        !editing && !drawingTool && !hand && !openId && !marquee && !preview.length && !panning &&
        <DrawingFormat key={selectedDrawings.map(d => d.id).join('/')} drawings={selectedDrawings}
          anchor={{ x: view.x + (box.x + box.width / 2) * view.scale, y: view.y + (box.y + box.height / 2) * view.scale,
            width: box.width * view.scale, height: box.height * view.scale }}
          busy={busy} apply={format} edit={() => openEditor(selectedDrawings[0])} remove={interactions.removeSelected} arrange={arrangeSelection} />}
      {box && selection.length > selectedDrawings.length && (canEdit || selection.length === 1) &&
        !editing && !drawingTool && !hand && !openId && !marquee && !preview.length && !panning && !lineDraft &&
        <SelectionActions key={selection.map(item => item.layout.id).join('/')} document={chosenDocument}
          anchor={{ x: view.x + (box.x + box.width / 2) * view.scale, y: view.y + (box.y + box.height / 2) * view.scale,
            width: box.width * view.scale, height: box.height * view.scale }}
          busy={busy} canEdit={canEdit} connecting={!!connectFrom} arrange={arrangeSelection}
          connect={() => setConnectFrom(connectFrom ? null : chosenDocument!.id)}
          frame={selection.some(item => !item.frame) && selection.length > 1 ? () => { wrapSelection() } : null}
          open={() => onOpen(chosenDocument!.id)} copyLink={() => copyLink(chosenDocument!.id)} remove={interactions.removeSelected} />}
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
      {!openId && collapsed && <div className="canvas-mode-bar" data-collapsed="">
        <CanvasAction icon={drawingTool ?? (hand ? 'hand' : 'pointer')} label="Show tools" aria-expanded={false} onClick={() => setCollapsed(false)} />
      </div>}
      {!openId && !collapsed && <div className="canvas-mode-bar" role="group" aria-label="Canvas interaction tools">
        <CanvasAction icon="pointer" label="Select (V)" aria-pressed={!hand && !additive && !drawingTool} onClick={() => chooseTool(false)} />
        <CanvasAction icon="hand" label="Hand (H)" aria-pressed={hand} onClick={() => chooseTool(true)} />
        <CanvasAction icon="multi" label="Toggle multiple selection" aria-pressed={additive}
          onClick={() => { chooseTool(false); setAdditive(!additive) }} />
        {canEdit && <>
          <span className="tool-divider" />
          <CanvasAction icon="document" label="Document (D)" aria-pressed={drawingTool === 'document'} disabled={busy} onClick={() => chooseTool(false, 'document')} />
          {drawingTools.map((kind, i) => <CanvasAction disabled={offline} key={kind} icon={kind}
            label={['Rectangle (R)', 'Ellipse (O)', 'Text (T)'][i]} aria-pressed={drawingTool === kind}
            data-locked={drawingTool === kind && locked || undefined}
            onClick={() => chooseTool(false, kind)} onDoubleClick={() => chooseTool(false, kind, true)} />)}
          <CanvasAction disabled={offline} icon="arrow" label="Arrow (A)" aria-pressed={drawingTool === 'arrow'} data-locked={drawingTool === 'arrow' && locked || undefined}
            onClick={() => chooseTool(false, 'arrow')} onDoubleClick={() => chooseTool(false, 'arrow', true)} />
          <CanvasAction icon="frame" label={selection.some(item => !item.frame) ? 'Frame selection (F)' : 'Frame (F)'} aria-pressed={drawingTool === 'frame'} data-locked={drawingTool === 'frame' && locked || undefined}
            disabled={busy} onClick={() => { if (!wrapSelection()) chooseTool(false, 'frame') }} onDoubleClick={() => { if (drawingTool === 'frame') chooseTool(false, 'frame', true) }} />
          <span className="tool-divider" />
          <CanvasAction icon="undo" label="Undo canvas action" disabled={busy || !canUndo} onClick={() => onHistory('undo')} />
          <CanvasAction icon="redo" label="Redo canvas action" disabled={busy || !canRedo} onClick={() => onHistory('redo')} />
        </>}
        <span className="tool-divider" />
        <CanvasAction icon="collapse" label="Hide tools" aria-expanded={true} onClick={() => setCollapsed(true)} />
      </div>}
      <div className="canvas-tools" role="group" aria-label="Canvas controls" inert={closing}>
        <button type="button" aria-label="Zoom canvas out" title="Zoom out" disabled={view.scale <= minScale} onClick={() => zoom(0.8)}>−</button>
        <Menu label={`View options, ${zoomPercent}`} trigger={zoomPercent}>{viewOptions}</Menu>
        <button type="button" aria-label="Zoom canvas in" title="Zoom in" disabled={view.scale >= maxScale} onClick={() => zoom(1.25)}>+</button>
        <button className="canvas-fit" type="button" aria-label="Fit to view" title="Fit to view"
          disabled={!items.length && !connections.length} onClick={() => fitToView()}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5" />
          </svg>
        </button>
      </div>
      {menu && !openId && <CanvasMenu at={menu.at} label="Canvas actions" onClose={closeMenu}>{(() => {
        const act = (action: () => void) => () => { closeMenu(); action() }
        if (activeLine) return canEdit ? <>
          <button type="button" disabled={busy} onClick={act(() => setLabeling(activeLine.connection.id))}>{activeLine.connection.label ? 'Edit label' : 'Add label'}</button>
          <button type="button" disabled={busy} data-destructive="" onClick={act(interactions.removeLine)}>Remove connection</button>
        </> : <p>Connection</p>
        if (!selection.length) return <>
          {canEdit && <>
            <button type="button" disabled={busy} onClick={act(() => onCreateDocument({ x: canvasCoordinate(menu.world.x), y: canvasCoordinate(menu.world.y) }))}>New document here</button>
            <button type="button" disabled={busy || !copied} onClick={act(() => pasteCopy(menu.world))}>Paste<kbd>{command}V</kbd></button>
          </>}
          <button type="button" disabled={!items.length} onClick={act(() => interactions.setSelection(items.map(item => item.layout.id)))}>Select all<kbd>{command}A</kbd></button>
          <hr />
          {viewOptions(closeMenu)}
        </>
        const onlyDrawings = selectedDrawings.length === selection.length
        return <>
          {chosenDocument && <>
            <button type="button" onClick={act(() => onOpen(chosenDocument.id))}>Open document</button>
            <button type="button" onClick={act(() => void copyLink(chosenDocument.id))}>Copy link</button>
          </>}
          {!canEdit && !chosenDocument && <button type="button" onClick={act(() => fitToView(selection.map(item => item.layout.id)))}>Fit selection</button>}
          {canEdit && <>
            {selection.length === 1 && onlyDrawings && <button type="button" disabled={busy} onClick={act(() => openEditor(selectedDrawings[0]))}>{selectedDrawings[0].kind === 'frame' ? 'Rename frame' : 'Edit text'}</button>}
            {selection.length === 1 && <button type="button" disabled={busy} onClick={act(() => setConnectFrom(selection[0].layout.id))}>Connect to another item</button>}
            {selectedDrawings.length > 0 && <>
              <hr />
              <button type="button" onClick={act(() => copySelection())}>Copy<kbd>{command}C</kbd></button>
              {onlyDrawings && <button type="button" disabled={busy} onClick={act(cutSelection)}>Cut<kbd>{command}X</kbd></button>}
              <button type="button" disabled={busy} onClick={act(duplicateSelection)}>Duplicate<kbd>{command}D</kbd></button>
            </>}
            <hr />
            <button type="button" disabled={busy} onClick={act(() => arrangeSelection('front'))}>Bring to front<kbd>]</kbd></button>
            <button type="button" disabled={busy} onClick={act(() => arrangeSelection('forward'))}>Bring forward<kbd>{command}]</kbd></button>
            <button type="button" disabled={busy} onClick={act(() => arrangeSelection('backward'))}>Send backward<kbd>{command}[</kbd></button>
            <button type="button" disabled={busy} onClick={act(() => arrangeSelection('back'))}>Send to back<kbd>[</kbd></button>
            {selection.some(item => !item.frame) && <button type="button" disabled={busy} onClick={act(wrapSelection)}>Frame selection<kbd>F</kbd></button>}
            <hr />
            <button type="button" disabled={busy} data-destructive="" onClick={act(interactions.removeSelected)}>
              {chosenDocument ? 'Move to Trash' : onlyDrawings && selectedDrawings.every(item => item.kind === 'frame') ? 'Remove frame, keep contents' : 'Delete'}</button>
          </>}
        </>
      })()}</CanvasMenu>}
      {deleting && <TrashConfirmation {...deleting} drawings={deleting.drawings.length} onConfirm={() => void confirmDelete()} onClose={() => setDeleting(null)} />}
      {interactions.shortcuts && <CanvasShortcuts canEdit={canEdit} onClose={() => interactions.setShortcuts(false)} />}
      <div ref={panel} inert={closing}>{children}</div>
    </section>
  )
}
