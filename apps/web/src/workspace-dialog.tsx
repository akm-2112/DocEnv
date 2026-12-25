import { useId, useLayoutEffect, useRef, type ReactNode } from 'react'
import { CanvasAction } from './canvas-action'

export function WorkspaceDialog({ title, context, busy = false, className = '', onClose, children }: {
  title: string
  context?: string
  busy?: boolean
  className?: string
  onClose: () => void
  children: ReactNode
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const headingId = useId()
  const contextId = useId()

  useLayoutEffect(() => {
    const element = dialog.current
    if (!element || element.open) return
    element.showModal()
    element.querySelector<HTMLElement>('[data-initial-focus]')?.focus({ preventScroll: true })
  }, [])

  return (
    <dialog className={`workspace-dialog ${className}`} ref={dialog} aria-labelledby={headingId}
      aria-describedby={context ? contextId : undefined} onClose={onClose}
      onCancel={(event) => { if (busy) event.preventDefault() }}>
      <header className="workspace-dialog-heading">
        <h2 id={headingId}>{title}</h2>
        <CanvasAction icon="close" label={`Close ${title.toLowerCase()}`} disabled={busy} onClick={() => dialog.current?.close()} />
      </header>
      {context && <p id={contextId} className="workspace-dialog-context">{context}</p>}
      {children}
    </dialog>
  )
}
