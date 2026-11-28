import { useEffect, useState, type FormEvent } from 'react'
import { ProjectInviteForm } from './project-invite'

type Project = {
  id: string
  name: string
}

type ProjectListData = {
  projects: Project[]
  canCreateProject: boolean
  canInviteToProjects: boolean
}

type ProjectList =
  | { status: 'loading' }
  | ({ status: 'ready' } & ProjectListData)
  | { status: 'error' }

export function Workspace({ onSessionExpired }: { onSessionExpired: () => void }) {
  const [list, setList] = useState<ProjectList>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const [name, setName] = useState('')
  const [creating, setCreating] = useState(false)
  const [createError, setCreateError] = useState('')
  const [createdMessage, setCreatedMessage] = useState('')
  const [inviteProjectId, setInviteProjectId] = useState<string | null>(null)

  useEffect(() => {
    const request = new AbortController()

    async function loadProjects() {
      try {
        const response = await fetch('/api/projects', { signal: request.signal })
        if (response.status === 401) {
          if (!request.signal.aborted) onSessionExpired()
          return
        }
        if (!response.ok) throw new Error('Project list request failed')

        const data: ProjectListData = await response.json()
        if (!request.signal.aborted) setList({ ...data, status: 'ready' })
      } catch {
        if (!request.signal.aborted) setList({ status: 'error' })
      }
    }

    void loadProjects()
    return () => request.abort()
  }, [attempt, onSessionExpired])

  function retry() {
    setList({ status: 'loading' })
    setAttempt((current) => current + 1)
  }

  async function createProject(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setCreateError('')
    setCreatedMessage('')

    const projectName = name.trim()
    if (!projectName) {
      setCreateError('Enter a project name.')
      return
    }

    setCreating(true)
    try {
      const response = await fetch('/api/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: projectName }),
      })
      if (response.status === 401) {
        onSessionExpired()
        return
      }
      if (!response.ok) throw new Error('Project creation failed')

      const project: Project = await response.json()
      setName('')
      setCreatedMessage(`Created ${project.name}.`)
      setAttempt((current) => current + 1)
    } catch {
      setCreateError('Couldn’t create the project. Try again.')
    } finally {
      setCreating(false)
    }
  }

  return (
    <section aria-labelledby="projects-heading">
      <h1 id="projects-heading">Projects</h1>
      {list.status === 'ready' && list.canCreateProject && (
        <form className="state project-form" onSubmit={createProject}>
          <div className="project-form-fields">
            <label>
              Project name
              <input
                name="name"
                value={name}
                onChange={(event) => {
                  setName(event.target.value)
                  setCreateError('')
                }}
                aria-invalid={!!createError && !name.trim() ? true : undefined}
                disabled={creating}
                required
              />
            </label>
            <button type="submit" disabled={creating}>
              {creating ? 'Creating…' : 'Create project'}
            </button>
          </div>
          {createError && <p role="alert">{createError}</p>}
        </form>
      )}
      {createdMessage && <p role="status">{createdMessage}</p>}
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
              {list.projects.map((project) => (
                <li key={project.id}>
                  <div className="project-card-heading">
                    <a href={`/projects/${project.id}`}>{project.name}</a>
                    {list.canInviteToProjects && (
                      <button
                        type="button"
                        aria-label={`Invite to ${project.name}`}
                        aria-expanded={inviteProjectId === project.id}
                        onClick={() => setInviteProjectId((current) => current === project.id ? null : project.id)}
                      >
                        Invite
                      </button>
                    )}
                  </div>
                  {list.canInviteToProjects && inviteProjectId === project.id && (
                    <ProjectInviteForm projectId={project.id} onSessionExpired={onSessionExpired} />
                  )}
                </li>
              ))}
            </ul>
          )
      )}
    </section>
  )
}
