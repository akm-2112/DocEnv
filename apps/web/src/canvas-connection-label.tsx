import { useEffect, useRef, useState, type CSSProperties } from 'react'

export function CanvasConnectionLabel({ label, style, active, canEdit, busy, onSelect, onSave, onRemove }: {
  label: string | null | undefined
  style: CSSProperties
  active: boolean
  canEdit: boolean
  busy: boolean
  onSelect: () => void
  onSave: (label: string) => Promise<boolean>
  onRemove: () => void
}) {
  const [draft, setDraft] = useState<string | null>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const editing = active && canEdit && draft !== null

  useEffect(() => {
    if (!active || !canEdit) setDraft(null)
  }, [active, canEdit])

  function close() {
    setDraft(null)
    trigger.current?.focus({ preventScroll: true })
  }

  return (
    <div className="canvas-connection-label" data-connection="" style={style}>
      {canEdit && (active || label) ? (
        <button type="button" className="canvas-label-text" ref={trigger} aria-disabled={busy} aria-expanded={editing}
          aria-label={label ? `Edit connection label: ${label}` : 'Add label'}
          title={label ?? undefined} onClick={() => {
            if (busy) return
            onSelect()
            setDraft(label ?? '')
          }}>{label || 'Add label'}</button>
      ) : label && <span className="canvas-label-text" title={label}>{label}</span>}
      {active && canEdit && (
        <button type="button" disabled={busy} onClick={onRemove}>Remove connection</button>
      )}
      {editing && (
        <form className="canvas-label-form" aria-label="Edit connection label" onSubmit={async (event) => {
          event.preventDefault()
          if (!busy && await onSave(draft.trim())) close()
        }} onKeyDown={(event) => {
          if (event.key !== 'Escape') return
          event.stopPropagation()
          close()
        }}>
          <input autoFocus aria-label="Connection label" value={draft} maxLength={120} readOnly={busy}
            placeholder="e.g. depends on" onChange={(event) => setDraft(event.target.value)} />
          <button type="submit" disabled={busy}>Save</button>
          <button type="button" onClick={close}>Cancel</button>
        </form>
      )}
    </div>
  )
}
