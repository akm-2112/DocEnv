import { useRef, useState, type CSSProperties } from 'react'

export function CanvasConnectionLabel({ label, style, active, editing, canEdit, busy, onSelect, onEdit, onSave, onClose }: {
  label: string | null
  style: CSSProperties
  active: boolean
  editing: boolean
  canEdit: boolean
  busy: boolean
  onSelect: () => void
  onEdit: () => void
  onSave: (label: string) => Promise<boolean>
  onClose: () => void
}) {
  return (
    <div className="canvas-connection-label" data-connection="" style={style}>
      {label && (canEdit
        ? <button type="button" className="canvas-label-text" aria-disabled={busy} aria-expanded={editing}
            aria-label={`Connection label: ${label}`} onClick={() => active ? onEdit() : onSelect()} onDoubleClick={onEdit}>{label}</button>
        : <span className="canvas-label-text" title={label}>{label}</span>)}
      {editing && canEdit && <LabelForm label={label} busy={busy} onSave={onSave} onClose={onClose} />}
    </div>
  )
}

// Stays open until saved or cancelled, so a click elsewhere keeps the text.
function LabelForm({ label, busy, onSave, onClose }: {
  label: string | null
  busy: boolean
  onSave: (label: string) => Promise<boolean>
  onClose: () => void
}) {
  const [draft, setDraft] = useState(label ?? '')
  const [problem, setProblem] = useState('')
  const opened = useRef(label)
  return (
    <form className="canvas-label-form" aria-label="Edit connection label" onSubmit={async (event) => {
      event.preventDefault()
      if (busy) return
      const text = draft.trim()
      if (label !== opened.current && text !== (label ?? '')) {
        opened.current = label
        setProblem(label ? `A teammate changed this to “${label}”. Save again to replace it.`
          : 'A teammate removed this label. Save again to replace it.')
        return
      }
      if (await onSave(text)) onClose()
      else setProblem('Couldn’t save. Your text is still here.')
    }} onKeyDown={(event) => {
      if (event.key !== 'Escape') return
      event.stopPropagation()
      onClose()
    }}>
      <input autoFocus aria-label="Connection label" value={draft} maxLength={120} readOnly={busy}
        placeholder="e.g. depends on" onChange={(event) => setDraft(event.target.value)} />
      <button type="submit" disabled={busy}>Save</button>
      <button type="button" onClick={onClose}>Cancel</button>
      {problem && <p role="alert">{problem}</p>}
    </form>
  )
}
