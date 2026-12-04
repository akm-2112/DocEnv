import { lazy, Suspense, useState, type FormEvent } from 'react'

const DocumentContent = lazy(() => import('./document-content'))

export type DocumentCard = { id: string; title: string }

export function CanvasDocument({ card, documentsUrl, canEdit, onSaved, onClose, onSessionExpired, onUnsavedChange }: {
  card: DocumentCard
  documentsUrl: string
  canEdit: boolean
  onSaved: (card: DocumentCard) => void
  onClose: () => void
  onSessionExpired: () => void
  onUnsavedChange: (unsaved: boolean) => void
}) {
  const [draftTitle, setDraftTitle] = useState<string | null>(null)
  const title = draftTitle ?? card.title
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')
  const [fullScreen, setFullScreen] = useState(false)

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaving(true)
    setMessage('')
    try {
      const response = await fetch(`${documentsUrl}/${card.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title }),
      })
      if (response.status === 401) {
        onSessionExpired()
        return
      }
      if (response.status === 403) {
        setMessage('Edit access is required.')
        return
      }
      if (response.status === 400) {
        setMessage('Enter a title of 1–120 characters.')
        return
      }
      if (!response.ok) throw new Error('Document title request failed')

      const updated: DocumentCard = await response.json()
      setDraftTitle(null)
      onSaved(updated)
    } catch {
      setMessage('Couldn’t save the title. Try again.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="canvas-document" role="dialog" aria-label={card.title} data-full-screen={fullScreen || undefined}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return
        event.stopPropagation()
        if (fullScreen) setFullScreen(false)
        else if (!saving) onClose()
      }}>
      <header className="canvas-document-bar">
        <button type="button" autoFocus={!canEdit} disabled={saving} onClick={onClose}>Zoom out</button>
        <button type="button" onClick={() => setFullScreen((current) => !current)}>
          {fullScreen ? 'Exit full screen' : 'Full screen'}
        </button>
      </header>
      <div className="canvas-document-page">
        {canEdit ? (
          <form className="document-title-form" onSubmit={save}>
            <input aria-label="Document title" autoFocus value={title} onChange={(event) => setDraftTitle(event.target.value)}
              required maxLength={120} disabled={saving} />
            <button type="submit" disabled={saving || title === card.title}>
              {saving ? 'Saving…' : 'Save title'}
            </button>
          </form>
        ) : <h2>{card.title}</h2>}
        {message && <p role="alert">{message}</p>}
        <Suspense fallback={<p role="status">Loading editor…</p>}>
          <DocumentContent url={`${documentsUrl}/${card.id}/collaboration`} title={card.title} canEdit={canEdit}
            onSessionExpired={onSessionExpired} onUnsavedChange={onUnsavedChange} />
        </Suspense>
      </div>
    </section>
  )
}
