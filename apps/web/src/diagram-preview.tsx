import { useRef, useState } from 'react'
import { CanvasAction } from './canvas-action'

const fit = { scale: 1, x: 0, y: 0 }

export function DiagramPreview({ url, title }: { url: string; title: string }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [view, setView] = useState(fit)
  const drag = useRef<{ x: number; y: number } | null>(null)

  function zoom(factor: number, x = 0, y = 0) {
    setView(current => {
      const scale = Math.max(1, Math.min(12, current.scale * factor))
      const ratio = scale / current.scale
      return scale === 1 ? fit : { scale, x: x + (current.x - x) * ratio, y: y + (current.y - y) * ratio }
    })
  }

  return <>
    <button className="diagram-thumbnail" type="button" aria-label={`Expand diagram: ${title}`}
      onClick={() => { setView(fit); dialog.current?.showModal() }}>
      <img src={url} alt={title} className="document-mermaid-preview" />
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4H4v5m11-5h5v5m0 6v5h-5m-6 0H4v-5" /></svg>
    </button>
    <dialog className="diagram-viewer" ref={dialog} aria-label={title}
      onKeyDown={event => event.stopPropagation()} onWheel={event => event.stopPropagation()}>
      <header>
        <strong>{title}</strong>
        <CanvasAction icon="close" label="Close preview" onClick={() => dialog.current?.close()} />
      </header>
      <div className="diagram-stage" onWheel={event => {
        const rect = event.currentTarget.getBoundingClientRect()
        zoom(Math.exp(-event.deltaY * 0.002), event.clientX - rect.left - rect.width / 2, event.clientY - rect.top - rect.height / 2)
      }} onPointerDown={event => {
        event.currentTarget.setPointerCapture(event.pointerId)
        drag.current = { x: event.clientX - view.x, y: event.clientY - view.y }
      }} onPointerMove={event => {
        if (drag.current && event.currentTarget.hasPointerCapture(event.pointerId)) {
          setView({ ...view, x: event.clientX - drag.current.x, y: event.clientY - drag.current.y })
        }
      }} onLostPointerCapture={() => { drag.current = null }}>
        <img draggable={false} alt={title} src={url}
          style={{ width: `${view.scale * 100}%`, height: `${view.scale * 100}%`,
            transform: `translate(calc(-50% + ${view.x}px), calc(-50% + ${view.y}px))` }} />
      </div>
      <footer>
        <CanvasAction icon="minus" label="Zoom out" disabled={view.scale <= 1} onClick={() => zoom(0.8)} />
        <button type="button" aria-label="Fit diagram" title="Fit diagram" onClick={() => setView(fit)}>{Math.round(view.scale * 100)}%</button>
        <CanvasAction icon="add" label="Zoom in" disabled={view.scale >= 12} onClick={() => zoom(1.25)} />
      </footer>
    </dialog>
  </>
}
