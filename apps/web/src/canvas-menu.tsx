import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react'
import type { Point } from './canvas-layout'

// Opens at the pointer on large screens and as a sheet at the bottom on phones.
export function CanvasMenu({ at, label, onClose, children }: { at: Point; label: string; onClose: () => void; children: ReactNode }) {
  const menu = useRef<HTMLDivElement>(null)
  const pressed = useRef(false)
  const close = useRef(onClose)
  close.current = onClose
  const entries = () => [...menu.current!.querySelectorAll<HTMLElement>('button:not(:disabled), input')]

  useLayoutEffect(() => {
    const node = menu.current!, host = node.parentElement!
    node.style.left = Math.max(8, Math.min(at.x, host.clientWidth - node.offsetWidth - 8)) + 'px'
    node.style.top = Math.max(8, Math.min(at.y, host.clientHeight - node.offsetHeight - 8)) + 'px'
    entries()[0]?.focus({ preventScroll: true })
  }, [at])

  useEffect(() => {
    const dismiss = (event: Event) => {
      if (event.target instanceof Node && menu.current?.contains(event.target)) return
      close.current()
    }
    document.addEventListener('pointerdown', dismiss, true)
    document.addEventListener('wheel', dismiss, true)
    window.addEventListener('blur', dismiss)
    return () => {
      document.removeEventListener('pointerdown', dismiss, true)
      document.removeEventListener('wheel', dismiss, true)
      window.removeEventListener('blur', dismiss)
    }
  }, [])

  return <div className="canvas-menu menu-options" ref={menu} role="group" aria-label={label}
    onPointerDownCapture={() => { pressed.current = true }} onClickCapture={event => {
      // Lifting the finger that opened the menu must not choose the action under it.
      if (pressed.current || event.detail === 0) return
      event.preventDefault()
      event.stopPropagation()
    }}
    onContextMenu={event => event.preventDefault()} onKeyDown={event => {
      event.stopPropagation()
      if (event.key === 'Escape') { event.preventDefault(); onClose() }
      if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
      event.preventDefault()
      const all = entries(), current = all.indexOf(document.activeElement as HTMLElement)
      all[(current + (event.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length]?.focus()
    }}>{children}</div>
}
