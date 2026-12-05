import { lazy, Suspense, useState } from 'react'
import { DocumentTitle } from './document-title'

const DocumentContent = lazy(() => import('./document-content'))

export type DocumentCard = { id: string; title: string }

export function CanvasDocument({ card, documentsUrl, canEdit, onSaved, onClose, onSessionExpired, onUnsavedChange, onTitleUnsavedChange }: {
  card: DocumentCard
  documentsUrl: string
  canEdit: boolean
  onSaved: (card: DocumentCard) => void
  onClose: () => void
  onSessionExpired: () => void
  onUnsavedChange: (unsaved: boolean) => void
  onTitleUnsavedChange: (unsaved: boolean) => void
}) {
  const [fullScreen, setFullScreen] = useState(false)

  return (
    <section className="canvas-document" role="dialog" aria-label={card.title} data-full-screen={fullScreen || undefined}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return
        event.stopPropagation()
        if (fullScreen) setFullScreen(false)
        else onClose()
      }}>
      <header className="canvas-document-bar">
        <button type="button" autoFocus={!canEdit} onClick={onClose}>Zoom out</button>
        <button type="button" onClick={() => setFullScreen((current) => !current)}>
          {fullScreen ? 'Exit full screen' : 'Full screen'}
        </button>
      </header>
      <div className="canvas-document-page">
        {canEdit ? (
          <DocumentTitle card={card} url={`${documentsUrl}/${card.id}`} onSaved={onSaved}
            onSessionExpired={onSessionExpired} onUnsavedChange={onTitleUnsavedChange} />
        ) : <h2>{card.title}</h2>}
        <Suspense fallback={<p role="status">Loading editor…</p>}>
          <DocumentContent url={`${documentsUrl}/${card.id}/collaboration`} title={card.title} canEdit={canEdit}
            onSessionExpired={onSessionExpired} onUnsavedChange={onUnsavedChange} />
        </Suspense>
      </div>
    </section>
  )
}
