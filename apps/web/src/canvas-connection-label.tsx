import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { CanvasAction } from './canvas-action'

export function CanvasConnectionLabel({ version, label, style, active, canEdit, busy, onSelect, onSave, onRemove }: {
  version: string
  label: string | null | undefined
  style: CSSProperties
  active: boolean
  canEdit: boolean
  busy: boolean
  onSelect: () => void
  onSave: (label: string, version: string) => Promise<boolean>
  onRemove: () => void
}) {
  const [draft, setDraft] = useState<string | null>(null)
  const originalVersion = useRef(version)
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
        <CanvasAction icon="tag" ref={trigger} caption={label ?? undefined} aria-disabled={busy} aria-expanded={editing}
          label={label ? `Edit connection label: ${label}` : 'Add label'} onClick={() => {
            if (busy) return
            onSelect()
            originalVersion.current = version
            setDraft(label ?? '')
          }} />
      ) : label && <span className="canvas-label-text" title={label}>{label}</span>}
      {active && canEdit && (
        <CanvasAction icon="trash" label="Remove connection" disabled={busy} onClick={onRemove} />
      )}
      {editing && (
        <form className="canvas-label-form" aria-label="Edit connection label" onSubmit={async (event) => {
          event.preventDefault()
          if (!busy && await onSave(draft.trim(), originalVersion.current)) close()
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
