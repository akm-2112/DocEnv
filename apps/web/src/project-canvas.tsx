import { useEffect, useState } from 'react'

type CanvasState =
  | { status: 'loading' | 'unavailable' | 'error' }
  | { status: 'ready'; name: string; role: 'view' | 'edit' }

export function ProjectCanvas({ projectId, onSessionExpired }: {
  projectId: string
  onSessionExpired: () => void
}) {
  const [canvas, setCanvas] = useState<CanvasState>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const request = new AbortController()

    async function loadProject() {
      try {
        const response = await fetch(`/api/projects/${encodeURIComponent(projectId)}`, { signal: request.signal })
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

        const project: { name: string; role: 'view' | 'edit' } = await response.json()
        if (!request.signal.aborted) setCanvas({ status: 'ready', name: project.name, role: project.role })
      } catch {
        if (!request.signal.aborted) setCanvas({ status: 'error' })
      }
    }

    void loadProject()
    return () => request.abort()
  }, [projectId, attempt, onSessionExpired])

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
          </div>
          <section className="project-canvas" aria-label="Project canvas">
            <p>No documents yet.</p>
          </section>
        </>
      )}
    </section>
  )
}
