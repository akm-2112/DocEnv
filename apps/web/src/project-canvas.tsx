import { useEffect, useState } from 'react'
import { CanvasDocument, type DocumentCard } from './canvas-document'

type Project = { name: string; role: 'view' | 'edit'; documents: DocumentCard[] }
type CanvasState =
  | { status: 'loading' | 'unavailable' | 'error' }
  | ({ status: 'ready' } & Project)

export function ProjectCanvas({ projectId, onSessionExpired }: {
  projectId: string
  onSessionExpired: () => void
}) {
  const [canvas, setCanvas] = useState<CanvasState>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const [openDocumentId, setOpenDocumentId] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [createError, setCreateError] = useState('')
  const projectUrl = `/api/projects/${encodeURIComponent(projectId)}`
  const documentsUrl = `${projectUrl}/documents`
  const openDocument = canvas.status === 'ready' && canvas.documents.find((card) => card.id === openDocumentId)

  useEffect(() => {
    const request = new AbortController()

    async function loadProject() {
      try {
        const response = await fetch(projectUrl, { signal: request.signal })
        if (request.signal.aborted) return
        if (response.status === 401) {
          onSessionExpired()
          return
        }
        if (response.status === 404) {
          setCanvas({ status: 'unavailable' })
          return
        }
        if (!response.ok) throw new Error('Project request failed')

        const project: Project = await response.json()
        if (!request.signal.aborted) setCanvas({ ...project, status: 'ready' })
      } catch {
        if (!request.signal.aborted) setCanvas({ status: 'error' })
      }
    }

    void loadProject()
    return () => request.abort()
  }, [projectUrl, attempt, onSessionExpired])

  async function createDocument() {
    setCreating(true)
    setCreateError('')
    try {
      const response = await fetch(documentsUrl, { method: 'POST' })
      if (response.status === 401) {
        onSessionExpired()
        return
      }
      if (response.status === 403) {
        setCreateError('Edit access is required.')
        return
      }
      if (!response.ok) throw new Error('Document creation failed')

      const card: DocumentCard = await response.json()
      setCanvas((current) => current.status === 'ready' ? { ...current, documents: [...current.documents, card] } : current)
      setOpenDocumentId(card.id)
    } catch {
      setCreateError('Couldn’t create a document. Try again.')
    } finally {
      setCreating(false)
    }
  }

  function updateCard(updated: DocumentCard) {
    setCanvas((current) => current.status === 'ready'
      ? { ...current, documents: current.documents.map((card) => card.id === updated.id ? updated : card) }
      : current)
  }

  return (
    <section className="project-canvas-page" aria-label="Project">
      <a href="/">Back to workspace</a>
      {canvas.status === 'loading' && <p role="status">Opening project…</p>}
      {canvas.status === 'unavailable' && <p role="alert">This project is unavailable.</p>}
      {canvas.status === 'error' && (
        <div className="state">
          <p role="alert">Couldn’t open the project.</p>
          <button type="button" onClick={() => {
            setCanvas({ status: 'loading' })
            setAttempt((current) => current + 1)
          }}>Try again</button>
        </div>
      )}
      {canvas.status === 'ready' && (
        <>
          <div className="project-canvas-heading">
            <h1>{canvas.name}</h1>
            <span>{canvas.role === 'edit' ? 'Edit access' : 'View access'}</span>
            {canvas.role === 'edit' && (
              <button type="button" disabled={creating} onClick={createDocument}>
                {creating ? 'Creating…' : 'Create document'}
              </button>
            )}
          </div>
          {createError && <p role="alert">{createError}</p>}
          <section className="project-canvas" aria-label="Project canvas">
            {canvas.documents.length === 0 ? <p className="canvas-empty">No documents yet.</p> : (
              <ul className="document-cards" aria-label="Document cards">
                {canvas.documents.map((card) => (
                  <li key={card.id}>
                    <button type="button" aria-expanded={openDocumentId === card.id} onClick={() => setOpenDocumentId(card.id)}>
                      {card.title}
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {openDocument && (
              <CanvasDocument key={openDocument.id} card={openDocument} documentsUrl={documentsUrl}
                canEdit={canvas.role === 'edit'} onSaved={updateCard} onClose={() => setOpenDocumentId(null)}
                onSessionExpired={onSessionExpired} />
            )}
          </section>
        </>
      )}
    </section>
  )
}
