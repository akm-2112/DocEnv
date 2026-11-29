import { lazy, Suspense, useState, type FormEvent } from 'react'

const DocumentContent = lazy(() => import('./document-content'))

export type DocumentCard = { id: string; title: string }

export function CanvasDocument({ card, documentsUrl, canEdit, onSaved, onClose, onSessionExpired }: {
  card: DocumentCard
  documentsUrl: string
  canEdit: boolean
  onSaved: (card: DocumentCard) => void
  onClose: () => void
  onSessionExpired: () => void
}) {
  const [title, setTitle] = useState(card.title)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')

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
      setTitle(updated.title)
      onSaved(updated)
    } catch {
      setMessage('Couldn’t save the title. Try again.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="state canvas-document" aria-label="Open document">
      <button type="button" disabled={saving} onClick={onClose}>Close document</button>
      {canEdit ? (
        <form className="project-form-fields" onSubmit={save}>
          <label>
            Document title
            <input autoFocus value={title} onChange={(event) => setTitle(event.target.value)}
              required maxLength={120} disabled={saving} />
          </label>
          <button type="submit" disabled={saving || title === card.title}>
            {saving ? 'Saving…' : 'Save title'}
          </button>
        </form>
      ) : <h2>{card.title}</h2>}
      {message && <p role="alert">{message}</p>}
      <Suspense fallback={<p role="status">Loading editor…</p>}>
        <DocumentContent url={`${documentsUrl}/${card.id}/content`} canEdit={canEdit} onSessionExpired={onSessionExpired} />
      </Suspense>
    </section>
  )
}
