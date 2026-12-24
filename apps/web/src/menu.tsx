import './menu.css'
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'

// A small panel under or above its button. Escape, a click elsewhere or moving
// the focus away closes it.
export function Menu({ label, trigger, className, children }: {
  label: string
  trigger: ReactNode
  className?: string
  children: (close: () => void) => ReactNode
}) {
  const [open, setOpen] = useState(false)
  const container = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const id = useId()

  useEffect(() => {
    if (!open) return
    function dismiss(event: PointerEvent) {
      if (event.target instanceof Node && !container.current?.contains(event.target)) setOpen(false)
    }
    document.addEventListener('pointerdown', dismiss)
    return () => document.removeEventListener('pointerdown', dismiss)
  }, [open])

  function close() {
    setOpen(false)
    button.current?.focus({ preventScroll: true })
  }

  return <div className={`menu ${className ?? ''}`} ref={container} onKeyDown={event => {
    if (event.key !== 'Escape' || !open) return
    event.stopPropagation()
    event.preventDefault()
    close()
  }} onBlur={event => {
    if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false)
  }}>
    <button className="menu-trigger" type="button" ref={button} aria-label={label} title={label} aria-expanded={open}
      aria-controls={open ? id : undefined} onClick={() => setOpen(!open)}>{trigger}</button>
    {open && <div className="menu-options" id={id} role="group" aria-label={label}>{children(close)}</div>}
  </div>
}
