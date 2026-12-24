import { useEffect, useState } from 'react'
import { Menu } from './menu'

type Projects = { id: string; name: string }[]

function ProjectList({ projectId, onSessionExpired }: { projectId: string; onSessionExpired: () => void }) {
  const [projects, setProjects] = useState<Projects | 'error' | null>(null)
  useEffect(() => {
    const request = new AbortController()
    fetch('/api/projects', { signal: request.signal }).then(async response => {
      if (response.status === 401) return onSessionExpired()
      if (!response.ok) throw new Error('Projects request failed')
      setProjects((await response.json() as { projects: Projects }).projects)
    }).catch(() => { if (!request.signal.aborted) setProjects('error') })
    return () => request.abort()
  }, [onSessionExpired])
  if (!projects) return <p role="status">Loading projects…</p>
  if (projects === 'error') return <p role="alert">Couldn’t load your projects.</p>
  return projects.map(({ id, name }) => <a key={id} href={`/projects/${id}`} aria-current={id === projectId ? 'page' : undefined}>{name}</a>)
}

export function ProjectMenu({ projectId, canEdit, onReview, onTrash, onSessionExpired }: {
  projectId: string
  canEdit: boolean
  onReview?: () => void
  onTrash?: () => void
  onSessionExpired: () => void
}) {
  return <Menu className="project-menu" label="Project menu" trigger={
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg>}>{close => <>
    {canEdit ? <>
      <button type="button" disabled={!onReview} onClick={() => { close(); onReview?.() }}>Visual link health</button>
      <button type="button" disabled={!onTrash} onClick={() => { close(); onTrash?.() }}>Trash</button>
    </>
      : <p>You have View access.</p>}
    <a href="/">All projects</a>
    <hr />
    <ProjectList projectId={projectId} onSessionExpired={onSessionExpired} />
  </>}</Menu>
}
