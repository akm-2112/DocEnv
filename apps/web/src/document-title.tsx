import { ActiveDraft, type TitleDraft as Draft } from './document-draft'
import { useContext, useLayoutEffect, useEffect, useRef, useState } from 'react'
import type { DocumentCard } from './canvas-document'

type SaveError = 'conflict' | 'failed' | 'forbidden' | 'invalid'
const errors: Record<SaveError, string> = {
  conflict: 'Someone else changed the title. Use the saved title or save yours.',
  failed: 'Couldn’t save the title. Try again.',
  forbidden: 'Edit access is required to save the title.',
  invalid: 'Enter a title of 1–120 characters.',
}

export function DocumentTitle({ generation, paused, card, url, onSaved, onSessionExpired, onUnsavedChange }: {
  generation: string
  paused: boolean
  card: DocumentCard
  url: string
  onSaved: (card: DocumentCard) => void
  onSessionExpired: () => void
  onUnsavedChange: (unsaved: boolean) => void
}) {
  const capture = useContext(ActiveDraft)!
  const [draft, setDraft] = useState<Draft | null>(() => capture.recovery?.title ?? null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<SaveError | null>(null)
  const [saveNow, setSaveNow] = useState(false)
  const lifetime = useRef<AbortController | null>(null)
  const title = draft?.value.trim()
  const unsaved = saving || (draft !== null && title !== card.title)

  useLayoutEffect(() => {
    capture.title = draft && unsaved ? draft : undefined
    return () => { capture.title = undefined }
  }, [capture, draft, unsaved])

  useEffect(() => {
    const controller = new AbortController()
    lifetime.current = controller
    return () => controller.abort()
  }, [])
  useEffect(() => { onUnsavedChange(unsaved) }, [unsaved, onUnsavedChange])
  useEffect(() => () => onUnsavedChange(false), [onUnsavedChange])

  useEffect(() => {
    if (paused || !generation || !draft || !title || saving || error) return
    if (title === card.title) {
      const discard = window.setTimeout(() => setDraft((current) => current === draft ? null : current), 450)
      return () => window.clearTimeout(discard)
    }

    async function save() {
      const signal = lifetime.current?.signal
      if (!signal || signal.aborted) return
      setSaving(true)
      setSaveNow(false)
      try {
        const response = await fetch(url, {
          method: 'PATCH', signal: AbortSignal.any([signal, AbortSignal.timeout(30_000)]),
          headers: { 'X-DocEnv-User': capture.scope.userId, 'Content-Type': 'application/json' },
          body: JSON.stringify({ title, generation, previousTitle: draft?.previousTitle }),
        })
        if (signal?.aborted) return
        if (response.status === 401) {
          onSessionExpired()
          return
        }
        if (response.status === 409) {
          const current: { title: string; restored?: boolean } = await response.json()
          if (signal?.aborted) return
          if (current.restored) return setError('failed')
          onSaved({ id: card.id, title: current.title })
          return setError('conflict')
        }
        if (response.status === 403) return setError('forbidden')
        if (response.status === 400) return setError('invalid')
        if (!response.ok) throw new Error('Document title request failed')

        const updated: DocumentCard = await response.json()
        if (signal?.aborted) return
        setDraft((current) => current && current !== draft ? { ...current, previousTitle: updated.title } : null)
        onSaved(updated)
      } catch {
        if (!signal?.aborted) setError('failed')
      } finally {
        if (!signal?.aborted) setSaving(false)
      }
    }

    const timer = window.setTimeout(() => void save(), saveNow ? 0 : 450)
    return () => window.clearTimeout(timer)
  }, [capture, paused, generation, draft, title, card.id, card.title, error, saving, saveNow, url, onSaved, onSessionExpired])

  return (
    <form className="document-title-form" onSubmit={(event) => { event.preventDefault(); setSaveNow(true) }}>
      <input aria-label="Document title" readOnly={!generation} autoFocus value={generation && draft ? draft.value : card.title} required maxLength={120}
        onBlur={() => { if (draft && !saving) setSaveNow(true) }}
        onChange={(event) => {
          setDraft({ value: event.target.value, previousTitle: draft?.previousTitle ?? card.title })
          if (error === 'invalid') setError(null)
          setSaveNow(false)
        }} />
      {paused ? null : error ? (
        <div className="document-title-feedback">
          <p role="alert">{errors[error]}</p>
          {error === 'conflict' && (
            <button type="button" onClick={() => {
              setDraft((current) => current && { ...current, previousTitle: card.title })
              setError(null)
              setSaveNow(true)
            }}>Save my title</button>
          )}
          {error === 'failed' && <button type="button" onClick={() => { setError(null); setSaveNow(true) }}>Retry title</button>}
          <button type="button" onClick={() => { setDraft(null); setError(null); setSaveNow(false) }}>Use saved title</button>
        </div>
      ) : (
        <span className="document-title-status" role="status">
          {draft && !title ? 'Enter a title' : saving || unsaved ? 'Saving title…' : null}
        </span>
      )}
    </form>
  )
}
