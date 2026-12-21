import { createContext, useEffect, useRef, useState } from 'react'
import { CanvasAction } from './canvas-action'

export const ReviewLink = createContext<string | null>(null)

type Report = {
  checked: number
  documents: {
    id: string
    title: string
    path: string
    links: { linkId: string; visual: string; type: 'image' | 'excalidraw'; excerpt: string | null; suggestions: number }[]
  }[]
}

export function ProjectVisualLinks({ projectUrl, version, onOpen, onClose, onSessionExpired }: {
  projectUrl: string
  version: number
  onOpen: (documentId: string, linkId: string) => void
  onClose: () => void
  onSessionExpired: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [report, setReport] = useState<Report | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const element = dialog.current!
    element.showModal()
    return () => element.close()
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    async function load() {
      try {
        const response = await fetch(projectUrl + '/visual-links', { signal: controller.signal })
        if (response.status === 401) return onSessionExpired()
        if (!response.ok) throw new Error()
        const data: Report = await response.json()
        if (!controller.signal.aborted) {
          setReport(data)
          setFailed(false)
        }
      } catch {
        if (!controller.signal.aborted) setFailed(true)
      }
    }
    const timer = window.setTimeout(load, 120)
    return () => { window.clearTimeout(timer); controller.abort() }
  }, [projectUrl, version, attempt, onSessionExpired])

  const count = report?.documents.reduce((total, doc) => total + doc.links.length, 0)
  return <dialog ref={dialog} className="workspace-dialog visual-links" aria-labelledby="visual-links-heading"
    onCancel={onClose} onClick={event => {
      if (event.target === event.currentTarget) onClose()
    }}>
    <div>
      <header className="workspace-dialog-heading">
        <h2 id="visual-links-heading">Visual links</h2>
        <CanvasAction icon="close" label="Close visual links" onClick={onClose} />
      </header>
      {failed ? <p role="alert">Couldn’t check visual links. <button onClick={() => {
        setReport(null)
        setFailed(false)
        setAttempt(n => n + 1)
      }}>Retry</button></p> : !report ? <p role="status">Checking synced documents…</p> : <>
        <p role="status">{!report.checked ? 'No synced documents in this project.' :
          (count ? count + (count === 1 ? ' link needs' : ' links need') + ' review' : 'No links need review') +
          ' · ' + report.checked + (report.checked === 1 ? ' synced document checked' : ' synced documents checked')}</p>
        <div className="visual-link-list">
          {report.documents.map(doc => <section key={doc.id}>
            <h3>{doc.title}</h3>
            <small>{doc.path}</small>
            {doc.links.map(link => <button key={link.linkId} type="button" onClick={() => onOpen(doc.id, link.linkId)}>
              <strong>{link.visual}</strong>
              <small>{link.suggestions ? link.suggestions + (link.suggestions === 1 ? ' suggestion' : ' suggestions') : 'Select text'}</small>
              <span>{link.type === 'image' ? 'Image' : 'Drawing'} · {link.excerpt || 'Original passage unavailable'}</span>
            </button>)}
          </section>)}
        </div>
      </>}
    </div>
  </dialog>
}
