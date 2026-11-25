import { useEffect, useState } from 'react'

type Project = {
  id: string
  name: string
}

type ProjectList =
  | { status: 'loading' }
  | { status: 'ready'; projects: Project[] }
  | { status: 'error' }

export function Workspace() {
  const [list, setList] = useState<ProjectList>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const request = new AbortController()

    async function loadProjects() {
      try {
        const response = await fetch('/api/projects', { signal: request.signal })
        if (!response.ok) throw new Error('Project list request failed')

        const { projects }: { projects: Project[] } = await response.json()
        if (!request.signal.aborted) setList({ status: 'ready', projects })
      } catch {
        if (!request.signal.aborted) setList({ status: 'error' })
      }
    }

    void loadProjects()
    return () => request.abort()
  }, [attempt])

  function retry() {
    setList({ status: 'loading' })
    setAttempt((current) => current + 1)
  }

  return (
    <>
      <header className="workspace-header">
        <div className="container">DocEnv</div>
      </header>
      <main className="container">
        <h1>Projects</h1>
        {list.status === 'loading' && <p role="status">Loading projects…</p>}
        {list.status === 'error' && (
          <div className="state">
            <p role="alert">Couldn’t load projects.</p>
            <button type="button" onClick={retry}>Try again</button>
          </div>
        )}
        {list.status === 'ready' && (
          list.projects.length === 0
            ? <p className="state">No projects yet.</p>
            : (
              <ul className="project-list" role="list" aria-label="Saved projects">
                {list.projects.map((project) => <li key={project.id}>{project.name}</li>)}
              </ul>
            )
        )}
      </main>
    </>
  )
}
