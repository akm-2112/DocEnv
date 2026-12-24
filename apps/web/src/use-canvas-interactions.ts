import { attachedLines, contains, endAt, freeEnd, isAttached, shiftLine, type Connection, type End, type Target } from './canvas-arrows'
import { dropInFrames, releaseOutside, withMembers } from './canvas-frames'
import { drawingBox, type DrawingKind, type Drawing } from './canvas-drawings'
import { useEffect, useRef, useState, type Dispatch, type PointerEvent, type SetStateAction } from 'react'
import { layoutOf, lineChange, type Change, type HistoryDirection, type Layout } from './canvas-history'
import { intersecting, resize, translate, type Corner, type Item } from './canvas-transform'
import { initialView, zoomCanvasView, type CanvasView } from './canvas-view'
import type { Point } from './canvas-layout'
import { phoneEditorQuery } from './document-motion'

type Gesture = {
  pointerId: number
  start: Point
  moved: boolean
} & (
  | { kind: 'draw'; tool: DrawingKind }
  | { kind: 'drag'; items: Item[]; ids: string[]; corner?: Corner }
  | { kind: 'pan'; origin: CanvasView }
  | { kind: 'marquee'; previous: string[]; additive: boolean }
  | { kind: 'line'; grab: 'new' | 'first' | 'second' | 'both'; line?: Connection; from?: string }
)
type SurfaceEvent = PointerEvent<HTMLDivElement>
export type Tool = DrawingKind | 'arrow'
export type LineDraft = { line?: Connection; first: End; second: End }

function center(a: Point, b: Point) {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
}
function distance(a: Point, b: Point) {
  return Math.max(1, Math.hypot(a.x - b.x, a.y - b.y))
}

export function useCanvasInteractions({ items, view, setView, open, closing, editable, onLayout, onHistory,
  onClose, saveLine, objects, lines, fit, onOpen, drawings, createDrawing, editDrawing, wrapSelection }: {
  wrapSelection: () => boolean
  drawings: Drawing[]
  createDrawing: (tool: DrawingKind, box: ReturnType<typeof drawingBox>) => Promise<string | undefined>
  editDrawing: (drawing: Drawing) => void
  items: Item[]
  view: CanvasView
  setView: Dispatch<SetStateAction<CanvasView | null>>
  open: boolean
  closing: boolean
  editable: boolean
  onLayout: (action: Change) => Promise<boolean>
  onHistory: (direction: HistoryDirection) => void
  onClose: () => void
  saveLine: (line: Connection | undefined, first: End, second: End) => Promise<string | undefined>
  objects: Target[]
  lines: Connection[]
  fit: (selection?: string[]) => void
  onOpen: (id: string) => void
}) {
  const surface = useRef<HTMLDivElement>(null)
  const pointer = useRef<Gesture | null>(null)
  const touches = useRef(new Map<number, Point>())
  const pinch = useRef<{ start: Point; gap: number; view: CanvasView } | null>(null)
  const space = useRef(false)
  const suppressClick = useRef(false)
  const [shortcuts, setShortcuts] = useState(false)
  const [drawingTool, setDrawingTool] = useState<Tool | null>(null)
  const [locked, setLocked] = useState(false)
  const [draftBox, setDraftBox] = useState<ReturnType<typeof drawingBox> | null>(null)
  const [hand, setHand] = useState(() => matchMedia(phoneEditorQuery).matches)
  const [additive, setAdditive] = useState(false)
  const [selection, setSelection] = useState<string[]>([])
  const [selectedLine, setSelectedLine] = useState<string | null>(null)
  const [connectFrom, setConnectFrom] = useState<string | null>(null)
  const [lineDraft, setLineDraft] = useState<LineDraft | null>(null)
  const [panning, setPanning] = useState(false)
  const [preview, setPreview] = useState<Layout[]>([])
  const [marquee, setMarquee] = useState<{ start: Point; end: Point } | null>(null)
  const selected = new Set(selection)
  const chosen = items.filter(item => selected.has(item.layout.id))

  const selectedDrawings = drawings.filter(item => selected.has(item.id))

  function removeDrawings() {
    if (!editable || !selectedDrawings.length || selectedDrawings.length !== chosen.length) return
    const attached = attachedLines(lines, new Set(selectedDrawings.map(item => item.id)))
    // Frames release their contents. Only the boundary goes away.
    const removed = new Set(selectedDrawings.map(item => item.id))
    const members = items.map(item => item.layout).filter(item => item.frameId && removed.has(item.frameId) && !removed.has(item.id))
    void onLayout({ kind: 'drawing', before: selectedDrawings, after: [], lines: { before: attached, after: [] },
      moves: { before: members, after: members.map(item => ({ ...item, frameId: null })) } }).then(ok => {
      if (ok) setSelection([])
    })
  }

  function removeLine() {
    const line = lines.find(item => item.id === selectedLine)
    if (!editable || !line) return
    void onLayout(lineChange([line], [])).then(ok => {
      if (ok) setSelectedLine(current => current === line.id ? null : current)
    })
  }

  function selectLine(key: string) {
    setSelection([])
    setSelectedLine(key)
    setConnectFrom(null)
  }

  function selectCard(id: string, toggle: boolean) {
    setSelectedLine(null)
    setSelection(current => !toggle ? [id] : current.includes(id) ? current.filter(v => v !== id) : [...current, id])
  }

  function cancel() {
    const gesture = pointer.current
    pointer.current = null
    if (gesture?.kind === 'marquee') setSelection(gesture.previous)
    if (gesture) suppressClick.current = true
    setLineDraft(null)
    setDraftBox(null)
    setPreview([])
    setMarquee(null)
    setPanning(false)
  }

  function chooseTool(pan: boolean, tool: Tool | null = null, lock = false) {
    cancel()
    setDrawingTool(tool)
    setLocked(lock)
    if (tool) {
      setSelection([])
      setSelectedLine(null)
    }
    setHand(pan)
    setAdditive(false)
    setConnectFrom(null)
    surface.current?.focus({ preventScroll: true })
  }

  function leaveTool() {
    setDrawingTool(null)
    setLocked(false)
  }

  function local(event: SurfaceEvent): Point {
    const rect = event.currentTarget.getBoundingClientRect()
    return { x: event.clientX - rect.left - rect.width / 2, y: event.clientY - rect.top - rect.height / 2 }
  }

  function world(p: Point) {
    return { x: (p.x - view.x) / view.scale, y: (p.y - view.y) / view.scale }
  }

  function start(event: SurfaceEvent) {
    if (closing || (event.button !== 0 && event.button !== 1)) return
    if (!pointer.current) suppressClick.current = false
    const target = event.target as Element
    if (target.closest('textarea, .drawing-problem, .canvas-connection-label, .canvas-empty')) return
    const start = local(event)
    const pointerId = event.pointerId
    const touch = event.pointerType === 'touch'
    if (touch && !open) {
      touches.current.set(pointerId, start)
      if (touches.current.size >= 2) {
        cancel()
        suppressClick.current = true
        const [a, b] = touches.current.values()
        pinch.current = { start: center(a, b), gap: distance(a, b), view }
        for (const id of touches.current.keys()) event.currentTarget.setPointerCapture(id)
        setPanning(true)
        return
      }
    }
    if (pointer.current) return
    const grab = target.closest<HTMLElement>('[data-line-end]')?.dataset.lineEnd as 'first' | 'second' | undefined
    const lineId = grab ? selectedLine : target.closest<SVGElement>('[data-line-id]')?.dataset.lineId
    if (!drawingTool && (grab || target.closest('[data-connection]'))) {
      const line = lines.find(item => item.id === lineId)
      const whole = !grab && line && !isAttached(line.first) && !isAttached(line.second) && (!touch || selectedLine === line.id)
      if (line && (grab || whole) && editable && !hand && !space.current && event.button === 0) {
        pointer.current = { pointerId, start, moved: false, kind: 'line', grab: grab ?? 'both', line }
      }
      return
    }
    if (event.button === 1) event.preventDefault()
    const card = target.closest<HTMLElement>('[data-object-id]')?.dataset.objectId
    const handle = target.closest<HTMLElement>('[data-connect-id]')?.dataset.connectId
    const corner = target.closest<HTMLElement>('[data-resize]')?.dataset.resize as Corner | undefined
    const base = { pointerId, start, moved: false }
    const forcePan = space.current || event.button === 1
    if (!card && !handle && !corner && !open) event.currentTarget.focus({ preventScroll: true })
    if (!forcePan && editable && drawingTool) {
      event.preventDefault()
      if (drawingTool === 'arrow') pointer.current = { ...base, kind: 'line', grab: 'new' }
      else {
        pointer.current = { ...base, kind: 'draw', tool: drawingTool }
        setDraftBox(drawingBox(drawingTool, world(start), undefined, event.shiftKey))
      }
    } else if (!forcePan && !open && editable && handle) {
      pointer.current = { ...base, kind: 'line', grab: 'new', from: handle }
    } else if (!forcePan && !hand && !open && editable && !connectFrom && (card || corner)
      && (!touch || corner || selected.has(card!))) {
      const ids = corner || selected.has(card!) ? selection : [card!]
      const moving = corner ? chosen : withMembers(items, new Set(ids))
      if (!moving.length) return
      pointer.current = { ...base, kind: 'drag', items: moving, ids, corner }
      if (!corner) return // Keep click and double-click on the card until the drag threshold.
    } else if (forcePan || hand || touch || open) {
      pointer.current = { ...base, kind: 'pan', origin: view }
      if (card && !forcePan) return
    } else if (card || handle || corner) return
    else {
      pointer.current = { ...base, kind: 'marquee', previous: selection, additive: event.shiftKey || additive }
    }
    event.currentTarget.setPointerCapture(pointerId)
  }

  function transform(g: Extract<Gesture, {kind: 'drag'}>, end: Point, shift: boolean) {
    const dx = (end.x - g.start.x) / view.scale, dy = (end.y - g.start.y) / view.scale
    return g.corner ? releaseOutside(items, resize(g.items, g.corner, dx, dy, shift))
      : dropInFrames(items, translate(g.items, dx, dy, shift))
  }

  // Alt or Option leaves an end where it is dropped.
  function dragLine(g: Extract<Gesture, {kind: 'line'}>, end: Point, free: boolean): LineDraft {
    const from = world(g.start), to = world(end)
    const margin = 10 / view.scale
    const { line, grab } = g
    if (line && grab === 'both') return { line, ...shiftLine(line, to.x - from.x, to.y - from.y) }
    if (line && grab === 'first') return { line, first: endAt(to, objects, line.second, margin, free), second: line.second }
    if (line) return { line, first: line.first, second: endAt(to, objects, line.first, margin, free) }
    const first = g.from ? { id: g.from } : endAt(from, objects, freeEnd(to), margin, free)
    return { first, second: endAt(to, objects, first, margin, free) }
  }

  function move(event: SurfaceEvent) {
    const point = local(event)
    if (touches.current.has(event.pointerId)) touches.current.set(event.pointerId, point)
    const initial = pinch.current
    if (initial && touches.current.size >= 2) {
      const [a, b] = touches.current.values()
      const mid = center(a, b)
      const next = zoomCanvasView(initial.view, distance(a, b) / initial.gap, initial.start)
      setView({ ...next, x: next.x + mid.x - initial.start.x, y: next.y + mid.y - initial.start.y })
      return
    }
    const g = pointer.current
    if (!g || g.pointerId !== event.pointerId) return
    if (!g.moved) {
      if (distance(g.start, point) < 4) return
      g.moved = true
      suppressClick.current = true
      event.currentTarget.setPointerCapture(event.pointerId)
      if (g.kind === 'drag') {
        setSelection(g.ids)
        setSelectedLine(null)
      }
    }
    if (g.kind === 'draw') {
      setDraftBox(drawingBox(g.tool, world(g.start), world(point), event.shiftKey))
    } else if (g.kind === 'line') {
      const { line, first, second } = dragLine(g, point, event.altKey)
      setLineDraft({ line, first, second })
    } else if (g.kind === 'drag') {
      setPreview(transform(g, point, event.shiftKey))
    } else if (g.kind === 'marquee') {
      setMarquee({ start: g.start, end: point })
      const ids = intersecting(items, world(g.start), world(point))
      setSelection(g.additive ? [...new Set([...g.previous, ...ids])] : ids)
      setSelectedLine(null)
    } else {
      setPanning(true)
      setView({ ...g.origin, x: g.origin.x + point.x - g.start.x, y: g.origin.y + point.y - g.start.y })
    }
  }

  function commit(original: Item[], after: Layout[]) {
    if (!editable || !original.length) return
    const known = new Map([...items, ...original].map(item => [item.layout.id, item.layout]))
    const before = after.map(item => layoutOf(known.get(item.id)!))
    if (!before.some((s, i) => s.x !== after[i].x || s.y !== after[i].y ||
      s.width !== after[i].width || s.height !== after[i].height || s.frameId !== after[i].frameId)) return
    setPreview(after)
    void onLayout({ kind: 'layout', before, after }).finally(() => setPreview([]))
  }

  function finish(event: SurfaceEvent) {
    touches.current.delete(event.pointerId)
    if (pinch.current) {
      if (!touches.current.size) {
        pinch.current = null
        setPanning(false)
      }
      return
    }
    const g = pointer.current
    if (!g || g.pointerId !== event.pointerId) return
    pointer.current = null
    setPanning(false)
    setMarquee(null)
    if (g.kind === 'draw') {
      const box = drawingBox(g.tool, world(g.start), g.moved ? world(local(event)) : undefined, event.shiftKey)
      setDraftBox(null)
      suppressClick.current = true
      if (!locked) chooseTool(false)
      if (editable) void createDrawing(g.tool, box).then(id => {
        if (id && !locked) selectCard(id, false)
      })
    } else if (g.kind === 'drag' && g.moved) {
      setPreview([])
      commit(g.items, transform(g, local(event), event.shiftKey))
    } else if (g.kind === 'line') {
      if (!g.moved) return // A click selects. The arrow tool waits for a drag.
      const { line, first, second } = dragLine(g, local(event), event.altKey)
      const source = objects.find(item => item.id === g.from)
      if (!editable || (source && contains(source, world(local(event))))) return setLineDraft(null)
      setLineDraft({ line, first, second })
      if (!line && !locked) leaveTool()
      void saveLine(line, first, second).then(id => {
        if (id && !locked) selectLine(id)
      }).finally(() => setLineDraft(null))
    } else if (!g.moved && (g.kind === 'marquee' || g.kind === 'pan')) {
      if (open) onClose()
      else if (!(event.target as Element).closest('[data-object-id]') && !event.shiftKey) {
        setSelection([])
        setSelectedLine(null)
        setConnectFrom(null)
      }
    }
  }

  function reset() {
    cancel()
    touches.current.clear()
    pinch.current = null
    space.current = false
  }

  useEffect(() => {
    window.addEventListener('blur', reset)
    return () => window.removeEventListener('blur', reset)
  }, [])
  useEffect(() => { if (open) reset() }, [open])

  function zoom(factor: number) {
    setView(current => zoomCanvasView(current ?? initialView, factor, initialView))
  }

  useEffect(() => {
    if (open || shortcuts) return
    function up(event: KeyboardEvent) {
      if (event.code === 'Space') space.current = false
    }
    function down(event: KeyboardEvent) {
      const target = event.target as HTMLElement
      if (event.code === 'Space' && target.closest('[data-object-id]')) space.current = true
      if (event.defaultPrevented || event.isComposing || target.closest('input, textarea, select, [contenteditable], dialog, [role="dialog"]')
        || document.querySelector('dialog[open], [aria-modal="true"]')) return
      if (target !== document.body && !surface.current?.parentElement?.contains(target)) return
      const key = event.key.toLowerCase()
      const mod = event.ctrlKey || event.metaKey
      if (key === 'escape') {
        if (pointer.current || pinch.current) reset()
        else if (drawingTool) chooseTool(false)
        else { setSelection([]); setSelectedLine(null); setConnectFrom(null); setAdditive(false) }
      } else if (event.code === 'Space') {
        space.current = true
        if (target.closest('button,[role=button]')) return
      } else if (pointer.current || pinch.current || (event.altKey && (!key.startsWith('arrow') || mod))) return
      else if (mod && key === 'a') { setSelection(items.map(i => i.layout.id)); setSelectedLine(null) }
      else if (mod && key === 'z') { if (editable) onHistory(event.shiftKey ? 'redo' : 'undo') }
      else if (mod) return
      else if (key === '?') { space.current = false; setShortcuts(true) }
      else if (editable && (key === 'r' || key === 'o' || key === 't')) chooseTool(false, key === 'r' ? 'rectangle' : key === 'o' ? 'ellipse' : 'text')
      else if (editable && key === 'f') { if (!wrapSelection()) chooseTool(false, 'frame') }
      else if (editable && key === 'a') chooseTool(false, 'arrow')
      else if (key === 'v' || key === 'h') chooseTool(key === 'h')
      else if (key === '1' || key === '2') fit(key === '2' ? selection : undefined)
      else if (key === '0') setView(initialView)
      else if (['+', '=', '-'].includes(key)) zoom(key === '-' ? 0.8 : 1.25)
      else if (key === 'enter' && chosen.length === 1 && selectedDrawings.length && editable && !target.closest('button')) editDrawing(selectedDrawings[0])
      else if (key === 'enter' && !selectedDrawings.length && chosen.length === 1 && !target.closest('button,[role=button]')) onOpen(chosen[0].layout.id)
      else if ((key === 'delete' || key === 'backspace') && selectedLine && editable) removeLine()
      else if ((key === 'delete' || key === 'backspace') && selectedDrawings.length && editable) removeDrawings()
      else if (key.startsWith('arrow') && editable && !event.altKey && lines.some(line => line.id === selectedLine &&
        !(isAttached(line.first) && isAttached(line.second)))) {
        const line = lines.find(item => item.id === selectedLine)!
        const step = event.shiftKey ? 10 : 1
        void onLayout(lineChange([line], [shiftLine(line, key === 'arrowleft' ? -step : key === 'arrowright' ? step : 0,
          key === 'arrowup' ? -step : key === 'arrowdown' ? step : 0)]))
      } else if (key.startsWith('arrow') && chosen.length && editable) {
        const step = event.shiftKey ? 10 : 1
        const dx = key === 'arrowleft' ? -step : key === 'arrowright' ? step : 0
        const dy = key === 'arrowup' ? -step : key === 'arrowdown' ? step : 0
        const moving = withMembers(items, selected)
        if (event.altKey) commit(chosen, releaseOutside(items, resize(chosen, 'se', dx, dy, false)))
        else commit(moving, dropInFrames(items, translate(moving, dx, dy)))
      } else return
      event.preventDefault()
    }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
    }
  })

  return { drawingTool, draftBox, locked, selectedDrawings, removeDrawings, removeLine, shortcuts, setShortcuts, surface, hand, chooseTool, additive, setAdditive, selected, selectCard, selectedLine, selectLine,
    setSelectedLine, connectFrom, setConnectFrom, lineDraft, panning, marquee, preview, zoom,
    active: () => !!pointer.current || !!pinch.current,
    events: {
      onPointerDown: start, onPointerMove: move, onPointerUp: finish,
      onPointerCancel: reset,
      onLostPointerCapture: (event: SurfaceEvent) => {
        if (event.target === event.currentTarget && pointer.current?.pointerId === event.pointerId) reset()
      },
      onClickCapture: (event: React.MouseEvent) => {
        if (suppressClick.current && event.detail > 0) event.stopPropagation()
      },
    } }
}
