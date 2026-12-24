import { useEffect, useRef, useState, type ReactNode } from 'react'
import { CanvasAction } from './canvas-action'

type Trashed = { id: string; title: string; trashedAt: string; expiresAt: string; trashedBy: string | null }
const count = (value: number, noun: string) => `${value} ${noun}${value === 1 ? '' : 's'}`

function Dialog({ id, heading, className = '', role, onClose, children }: {
  id: string; heading: string; className?: string; role?: 'alertdialog'; onClose: () => void; children: ReactNode
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const element = dialog.current!
    element.showModal()
    // The browser would choose Close, the first button.
    element.querySelector<HTMLElement>('.primary-action')?.focus()
    return () => element.close()
  }, [])
  return <dialog ref={dialog} className={`workspace-dialog project-trash ${className}`} role={role} aria-labelledby={id}
    onCancel={event => { event.preventDefault(); onClose() }} onKeyDown={event => event.stopPropagation()}
    onClick={event => { if (event.target === event.currentTarget) onClose() }}>
    <div>
      <header className="workspace-dialog-heading">
        <h2 id={id}>{heading}</h2>
        <CanvasAction icon="close" label="Close" onClick={onClose} />
      </header>
      {children}
    </div>
  </dialog>
}

export function TrashConfirmation({ documents, drawings, synced, onConfirm, onClose }: {
  documents: { id: string; title: string }[]
  drawings: number
  synced: number
  onConfirm: () => void
  onClose: () => void
}) {
  return <Dialog id="trash-confirm-heading" role="alertdialog" onClose={onClose}
    heading={documents.length === 1 ? 'Move this document to Trash?' : `Move ${count(documents.length, 'document')} to Trash?`}>
    <p>{documents.slice(0, 3).map(item => item.title).join(', ')}{documents.length > 3 && ` and ${documents.length - 3} more`}</p>
    <p>You can restore {documents.length === 1 ? 'it' : 'them'} for 30 days, with the same link, history and connections.</p>
    {drawings > 0 && <p>{count(drawings, 'selected drawing')} will also be deleted. Undo brings {drawings === 1 ? 'it' : 'them'} back.</p>}
    {synced > 0 && <p>{count(synced, 'synced document')} will stay. Remove {synced === 1 ? 'its file' : 'the files'} from Git first.</p>}
    <div className="trash-actions">
      <button type="button" onClick={onClose}>Cancel</button>
      <button type="button" className="primary-action" onClick={onConfirm}>Move to Trash</button>
    </div>
  </Dialog>
}

export function ProjectTrash({ projectUrl, version, onRestore, onClose, onSessionExpired }: {
  projectUrl: string
  version: unknown
  onRestore: (ids: string[]) => Promise<boolean>
  onClose: () => void
  onSessionExpired: () => void
}) {
  const [trash, setTrash] = useState<{ documents: Trashed[]; canDelete: boolean } | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [query, setQuery] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [deleting, setDeleting] = useState<string | null>(null)

  useEffect(() => {
    const request = new AbortController()
    fetch(projectUrl + '/trash', { signal: request.signal }).then(async response => {
      if (response.status === 401) return onSessionExpired()
      if (!response.ok) throw new Error('Trash request failed')
      setTrash(await response.json())
      setFailed(false)
    }).catch(() => { if (!request.signal.aborted) setFailed(true) })
    return () => request.abort()
  }, [projectUrl, version, attempt, onSessionExpired])

  async function act(work: () => Promise<boolean>, done: string) {
    setBusy(true)
    setMessage('')
    const ok = await work()
    setMessage(ok ? done : 'That didn’t work. Check the list and try again.')
    setDeleting(null)
    setAttempt(value => value + 1)
    setBusy(false)
  }
  async function deleteForever(id: string) {
    try {
      const response = await fetch(`${projectUrl}/trash/${id}`, { method: 'DELETE' })
      if (response.status === 401) onSessionExpired()
      return response.ok
    } catch { return false }
  }
  const words = query.trim().toLowerCase()
  const shown = trash?.documents.filter(item => item.title.toLowerCase().includes(words)) ?? []
  const days = (item: Trashed) => Math.max(0, Math.ceil((Date.parse(item.expiresAt) - Date.now()) / 86_400_000))

  return <Dialog id="project-trash-heading" heading="Trash" onClose={onClose}>
    <p>Documents here are deleted forever after 30 days.</p>
    {message && <p role="status">{message}</p>}
    {failed ? <p role="alert">Couldn’t load the Trash. <button type="button" onClick={() => setAttempt(value => value + 1)}>Try again</button></p>
      : !trash ? <p role="status">Loading…</p>
      : !trash.documents.length ? <p>Trash is empty.</p> : <>
        <input type="search" aria-label="Filter deleted documents" placeholder="Filter by title" value={query} onChange={event => setQuery(event.target.value)} />
        {!shown.length && <p>No matching documents.</p>}
        <ul className="trash-list">{shown.map(item => <li key={item.id}>
          <div>
            <strong>{item.title}</strong>
            <small>Deleted{item.trashedBy ? ` by ${item.trashedBy}` : ''} on {new Date(item.trashedAt).toLocaleDateString()} · {days(item) ? `${count(days(item), 'day')} left` : 'Deleted soon'}</small>
          </div>
          {deleting === item.id ? <div className="trash-actions" role="group" aria-label={`Delete ${item.title} forever?`}>
            <span>This can’t be undone.</span>
            <button type="button" autoFocus onClick={() => setDeleting(null)}>Cancel</button>
            <button type="button" data-destructive="" disabled={busy} onClick={() => void act(() => deleteForever(item.id), `${item.title} was deleted forever.`)}>Delete forever</button>
          </div> : <div className="trash-actions">
            {trash.canDelete && <button type="button" disabled={busy} aria-label={`Delete ${item.title} forever`} onClick={() => setDeleting(item.id)}>Delete forever</button>}
            <button type="button" disabled={busy} aria-label={`Restore ${item.title}`} onClick={() => void act(() => onRestore([item.id]), `${item.title} is back on the canvas.`)}>Restore</button>
          </div>}
        </li>)}</ul>
      </>}
  </Dialog>
}
