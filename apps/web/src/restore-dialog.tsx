import { useEffect, useRef, useState } from 'react'
import type { Revision } from './revision-timeline'

export function RestoreDialog({ revision, url, expected, others, stale, onClose, onRestored, onReview, onSessionExpired }: {
  revision: Revision
  url: string
  expected: string
  others: boolean
  stale: boolean
  onClose: () => void
  onRestored: () => void
  onReview: () => Promise<void>
  onSessionExpired: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [busy, setBusy] = useState(false)
  const [conflict, setConflict] = useState(false)
  const [error, setError] = useState('')
  const review = conflict || stale
  useEffect(() => {
    const element = dialog.current!
    element.showModal()
    return () => element.close()
  }, [])

  async function confirm() {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      if (review) {
        await onReview()
        return
      }
      const response = await fetch(url + '/' + revision.id + '/restore', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ expectedLiveVersion: expected }),
      })
      // A restore event may already have replaced this session before the reply.
      if (!dialog.current?.open) return
      if (response.status === 401) return onSessionExpired()
      if (response.status === 409) return setConflict(true)
      if (!response.ok) {
        setError(response.status === 403 ? 'Edit access is required.' :
          response.status === 422 ? 'This revision or one of its images cannot be restored.' :
          'Couldn’t restore this revision. Refresh history and try again.')
        return
      }
      onRestored()
    } catch {
      setConflict(true)
      setError('Connection interrupted. Check the latest version before trying again.')
    } finally {
      setBusy(false)
    }
  }

  const author = revision.authorName || revision.contributorNames.filter(Boolean).join(', ')
  return <dialog className="restore-dialog" ref={dialog} aria-labelledby="restore-heading"
    onKeyDown={event => event.stopPropagation()} onCancel={event => { event.preventDefault(); if (!busy) onClose() }}>
    <h2 id="restore-heading">{review ? 'Document changed' : 'Restore this revision?'}</h2>
    <strong>{revision.title}</strong>
    <p>{[revision.name, new Date(revision.createdAt).toLocaleString(), author].filter(Boolean).join(' · ')}</p>
    {review ? <p role="alert">Review the latest changes and confirm again before restoring.</p> : <>
      <p>The current version will be saved in history. This revision will replace the title, text and diagrams for everyone.</p>
      {others && <p role="alert">Other people have this document open. Unsaved edits will stay in their tabs.</p>}
    </>}
    {error && <p role="alert">{error}</p>}
    <footer>
      <button autoFocus disabled={busy} onClick={onClose}>Cancel</button>
      <button disabled={busy} onClick={confirm}>{review ? 'Review latest changes' : 'Restore document'}</button>
    </footer>
  </dialog>
}
