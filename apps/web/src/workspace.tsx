import { useEffect, useId, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { PersonalTokens, AiPermissions } from './ai-access'
import { CanvasAction } from './canvas-action'
import { ProjectInviteForm } from './project-invite'
import { ProjectPreview, type ProjectPreviewLayout } from './project-preview'

type Project = {
  id: string
  name: string
  preview?: ProjectPreviewLayout
  canManageInvites: boolean
  canEdit: boolean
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

type ActiveDialog = { kind: 'create' | 'tokens' } | { kind: 'invites' | 'policy'; project: Project }

function ProjectActions({ project, onInvite, onPolicy }: { project: Project; onInvite: () => void; onPolicy: () => void }) {
  const [open, setOpen] = useState(false)
  const actions = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const menuId = useId()

  useEffect(() => {
    if (!open) return
    function dismiss(event: PointerEvent) {
      if (event.target instanceof Node && !actions.current?.contains(event.target)) setOpen(false)
    }
    document.addEventListener('pointerdown', dismiss)
    return () => document.removeEventListener('pointerdown', dismiss)
  }, [open])

  function closeMenu() {
    setOpen(false)
    trigger.current?.focus()
  }

  return (
    <div className="project-actions-menu" ref={actions} onKeyDown={(event) => {
      if (event.key !== 'Escape' || !open) return
      event.stopPropagation()
      closeMenu()
    }} onBlur={(event) => {
      if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false)
    }}>
      <CanvasAction icon="more" label={`Actions for ${project.name}`} ref={trigger}
        aria-expanded={open} aria-controls={open ? menuId : undefined} onClick={() => setOpen(!open)} />
      {open && (
        <div className="project-action-options" id={menuId} role="group" aria-label="Project actions">
          <button type="button" onClick={() => {
            closeMenu()
            onInvite()
          }}>Manage invitations</button>
          <button type="button" onClick={() => { closeMenu(); onPolicy() }}>AI permissions</button>
        </div>
      )}
    </div>
  )
}

function WorkspaceDialog({ title, context, busy = false, onClose, children }: {
  title: string
  context?: string
  busy?: boolean
  onClose: () => void
  children: ReactNode
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const headingId = useId()
  const contextId = useId()

  useLayoutEffect(() => {
    const element = dialog.current
    if (!element || element.open) return
    element.showModal()
    element.querySelector<HTMLElement>('[data-initial-focus]')?.focus({ preventScroll: true })
  }, [])

  return (
    <dialog className="workspace-dialog" ref={dialog} aria-labelledby={headingId}
      aria-describedby={context ? contextId : undefined} onClose={onClose}
      onCancel={(event) => { if (busy) event.preventDefault() }}>
      <header className="workspace-dialog-heading">
        <h2 id={headingId}>{title}</h2>
        <CanvasAction icon="close" label={`Close ${title.toLowerCase()}`} disabled={busy} onClick={() => dialog.current?.close()} />
      </header>
      {context && <p id={contextId} className="workspace-dialog-context">{context}</p>}
      {children}
    </dialog>
  )
}

export function Workspace({ onSessionExpired }: { onSessionExpired: () => void }) {
  const [list, setList] = useState<ProjectList>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const [name, setName] = useState('')
  const [creating, setCreating] = useState(false)
  const [createError, setCreateError] = useState('')
  const [busy, setBusy] = useState(false)
  const [dialog, setDialog] = useState<ActiveDialog | null>(null)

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

  function openCreate() {
    setName('')
    setCreateError('')
    setDialog({ kind: 'create' })
  }

  async function createProject(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (creating) return
    setCreateError('')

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

      const project: Pick<Project, 'id'> = await response.json()
      window.location.assign(`/projects/${encodeURIComponent(project.id)}`)
    } catch {
      setCreateError('Couldn’t create the project. Try again.')
    } finally {
      setCreating(false)
    }
  }

  return (
    <section aria-labelledby="projects-heading">
      <header className="workspace-projects-heading">
        <h1 id="projects-heading">Projects</h1>
        {list.status === 'ready' && <CanvasAction icon="key" label="Personal access tokens" aria-haspopup="dialog"
          onClick={() => setDialog({ kind: 'tokens' })} />}
        {list.status === 'ready' && list.canCreateProject && (
          <button className="primary-action" type="button" aria-haspopup="dialog" onClick={openCreate}>Create project</button>
        )}
      </header>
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
              {list.projects.map((project) => {
                const canInvite = list.canInviteToProjects && project.canManageInvites
                return (
                  <li className="project-card" key={project.id} data-has-actions={canInvite || undefined}>
                    <a className="project-card-link" href={`/projects/${encodeURIComponent(project.id)}`}>
                      <ProjectPreview layout={project.preview} />
                      <span className="project-card-name">{project.name}</span>
                    </a>
                    {canInvite && <ProjectActions project={project} onInvite={() => setDialog({ kind: 'invites', project })}
                      onPolicy={() => setDialog({ kind: 'policy', project })} />}
                  </li>
                )
              })}
            </ul>
          )
      )}
      {dialog?.kind === 'tokens' && list.status === 'ready' && (
        <WorkspaceDialog title="Personal access tokens" busy={busy} onClose={() => setDialog(null)}>
          <PersonalTokens projects={list.projects} busy={busy} setBusy={setBusy} onSessionExpired={onSessionExpired} />
        </WorkspaceDialog>
      )}
      {dialog?.kind === 'policy' && (
        <WorkspaceDialog title="AI permissions" context={dialog.project.name} busy={busy} onClose={() => setDialog(null)}>
          <AiPermissions projectId={dialog.project.id} busy={busy} setBusy={setBusy} onSessionExpired={onSessionExpired} />
        </WorkspaceDialog>
      )}
      {dialog?.kind === 'create' && (
        <WorkspaceDialog title="Create project" busy={creating} onClose={() => setDialog(null)}>
          <form className="project-form" onSubmit={createProject}>
            <label>
              Project name
              <input name="name" value={name} data-initial-focus required readOnly={creating}
                aria-invalid={!!createError && !name.trim() || undefined}
                onChange={(event) => {
                  setName(event.target.value)
                  setCreateError('')
                }} />
            </label>
            {createError && <p role="alert">{createError}</p>}
            <button className="primary-action" type="submit" disabled={creating}>
              {creating ? 'Creating…' : 'Create project'}
            </button>
          </form>
        </WorkspaceDialog>
      )}
      {dialog?.kind === 'invites' && (
        <WorkspaceDialog title="Manage invitations" context={dialog.project.name} onClose={() => setDialog(null)}>
          <ProjectInviteForm projectId={dialog.project.id} onSessionExpired={onSessionExpired} />
        </WorkspaceDialog>
      )}
    </section>
  )
}
