import { useEffect, useId, useRef, useState } from 'react'
import { CanvasAction } from './canvas-action'

export function DiagramAddMenu({ onMermaid, onDraw, onImport, onImage }: {
  onMermaid?: () => void
  onImage?: () => void
  onDraw: () => void
  onImport: () => void
}) {
  const [open, setOpen] = useState(false)
  const wrapper = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const menuId = useId()

  useEffect(() => {
    if (!open) return
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Node && !wrapper.current?.contains(event.target)) setOpen(false)
    }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [open])

  function choose(action: () => void) {
    setOpen(false)
    action()
  }

  return (
    <div className="document-diagram-add" ref={wrapper} onBlur={event => {
      if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false)
    }} onKeyDown={event => {
      if (!open || event.key !== 'Escape') return
      event.stopPropagation()
      setOpen(false)
      trigger.current?.focus()
    }}>
      <CanvasAction icon="add" label="Add diagram" ref={trigger} aria-expanded={open}
        aria-controls={open ? menuId : undefined} onClick={() => setOpen(!open)} />
      {open && (
        <div className="document-diagram-add-options document-tool-options document-tool-panel" id={menuId}
          role="group" aria-label="Add diagram options">
          {onMermaid && <button type="button" onClick={() => choose(onMermaid)}>Add Mermaid</button>}
          {onImage && <button type="button" onClick={() => choose(onImage)}>Upload image</button>}
          <button type="button" onClick={() => choose(onDraw)}>Draw diagram</button>
          <button type="button" onClick={() => choose(onImport)}>Import Excalidraw</button>
        </div>
      )}
    </div>
  )
}
