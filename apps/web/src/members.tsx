import './members.css'
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { initials } from './account'
import { CanvasAction } from './canvas-action'
import { ProjectInviteForm } from './project-invite'

type Role = 'view' | 'edit'
type Person = { id: string; name: string; email: string }
type WorkspaceMember = Person & { role: 'admin' | 'member'; active: boolean; canReset?: boolean; projects?: { id: string; name: string; role: Role }[] }
type ProjectMember = Person & { admin: boolean; role: Role | null }
type PageProps = { userId: string; busy: boolean; setBusy: (busy: boolean) => void; onSessionExpired: () => void }

// Loads a list and saves changes to it. The header stops a change from reaching
// a different account signed in from another tab.
function useMembers<T>(url: string | null, { userId, setBusy, onSessionExpired }: PageProps) {
  const [data, setData] = useState<T | null>(null)
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null)
  const request = useRef<AbortController>(null)

  const load = useCallback(async () => {
    if (!url) return
    request.current?.abort()
    const { signal } = request.current = new AbortController()
    try {
      const response = await fetch(url, { signal, headers: { 'X-DocEnv-User': userId } })
      if (signal.aborted) return
      if (response.status === 401) return onSessionExpired()
      if (!response.ok) throw new Error()
      const next = await response.json()
      if (!signal.aborted) setData(next)
    } catch {
      if (signal.aborted) return
      setData(null)
      setResult({ ok: false, text: 'Couldn’t load members.' })
    }
  }, [url, userId, onSessionExpired])

  useEffect(() => {
    void load()
    return () => request.current?.abort()
  }, [load])

  async function change(method: string, target: string, body: object | undefined, done: string) {
    setBusy(true)
    setResult(null)
    try {
      const response = await fetch(target, {
        method, headers: { 'X-DocEnv-User': userId, ...(body && { 'Content-Type': 'application/json' }) }, body: body && JSON.stringify(body),
      })
      if (response.status === 401) {
        onSessionExpired()
        return false
      }
      const reply = response.status === 204 ? {} : await response.json().catch(() => ({})) as { message?: string }
      const { message } = reply
      setResult(response.ok ? { ok: true, text: done }
        : { ok: false, text: response.status < 500 && message ? message.replace(/\.$/, '') + '.' : 'Couldn’t save the change. Try again.' })
      await load()
      return response.ok && reply
    } catch {
      setResult({ ok: false, text: 'Couldn’t save the change. Try again.' })
      return false
    } finally { setBusy(false) }
  }

  const status = <p className="members-status" role={result?.ok === false ? 'alert' : 'status'}>{result?.text}</p>
  const pending = result?.ok === false
    ? <p role="alert">{result.text} <button type="button" onClick={() => { setResult(null); void load() }}>Try again</button></p>
    : <p role="status">Loading members…</p>
  return { data, change, status, pending }
}

function projectNames(projects: { name: string }[]) {
  const more = projects.length - 3
  return (projects.slice(0, 3).map(project => project.name).join(', ') || 'No projects') + (more > 0 ? ` and ${more} more` : '')
}

function PersonRow({ person, you, note, children }: { person: Person; you: boolean; note?: string; children?: ReactNode }) {
  return <li className="member-row">
    <span className="member-initials" aria-hidden="true">{initials(person.name)}</span>
    <span className="member-person">
      <strong>{person.name}{you && ' (you)'}</strong>
      <small>{person.email}</small>
      {note && <small>{note}</small>}
    </span>
    {children && <span className="member-actions">{children}</span>}
  </li>
}

function ResetLink({ name, url, expiresAt, onDone }: { name: string; url: string; expiresAt: string; onDone: () => void }) {
  const [copied, setCopied] = useState('')
  const field = useRef<HTMLInputElement>(null)
  useEffect(() => {
    field.current?.focus({ preventScroll: true })
    field.current?.scrollIntoView({ block: 'center' })
  }, [])
  return <section className="member-reset">
    <strong>Send this link to {name} privately</strong>
    <p>It works once, until {new Date(expiresAt).toLocaleTimeString(undefined, { timeStyle: 'short' })}. Using it signs them out everywhere and revokes their tokens and SSH keys.</p>
    <input ref={field} aria-label="Password reset link" readOnly value={url} onFocus={event => event.target.select()} />
    <footer>
      <span role="status">{copied}</span>
      <button type="button" onClick={onDone}>Done</button>
      <button type="button" className="primary-action" onClick={async () => {
        try { await navigator.clipboard.writeText(url); setCopied('Link copied.') }
        catch { setCopied('Select the link and copy it.') }
      }}>Copy link</button>
    </footer>
  </section>
}

function Reactivate({ member, busy, onCancel, onConfirm }: {
  member: WorkspaceMember; busy: boolean; onCancel: () => void; onConfirm: (projects: string[]) => void
}) {
  const projects = member.projects ?? []
  return <li>
    <form className="member-return" onSubmit={event => {
      event.preventDefault()
      onConfirm(new FormData(event.currentTarget).getAll('project').map(String))
    }}>
      <strong>Reactivate {member.name}</strong>
      <p>{projects.length ? 'Choose the projects they can open again.' : 'They have no projects. Add them to one afterwards.'} They return as a member with their old password.</p>
      {projects.map((project, index) => <label key={project.id}>
        <input type="checkbox" name="project" value={project.id} disabled={busy} autoFocus={!index} /> {project.name}
        <small>{project.role === 'edit' ? 'Edit' : 'View'}</small>
      </label>)}
      <footer>
        <button type="button" disabled={busy} autoFocus={!projects.length} onClick={onCancel}>Cancel</button>
        <button className="primary-action" disabled={busy}>Reactivate</button>
      </footer>
    </form>
  </li>
}

export function WorkspaceMembers({ onInvite, ...props }: PageProps & { onInvite: () => void }) {
  const { data, change, status, pending } = useMembers<{ canManage: boolean; members: WorkspaceMember[] }>('/api/workspace/members', props)
  const [reset, setReset] = useState<{ name: string; url: string; expiresAt: string } | null>(null)
  const [returning, setReturning] = useState<string | null>(null)
  if (!data) return pending
  const { busy, userId } = props
  const path = (id: string) => '/api/workspace/members/' + encodeURIComponent(id)
  const active = data.members.filter(member => member.active), inactive = data.members.filter(member => !member.active)

  function setRole(member: WorkspaceMember, role: string) {
    if (role === 'admin' && !window.confirm(`Make ${member.name} a workspace admin? Admins can read every project, invite people and manage members.`)) return
    void change('PATCH', path(member.id), { role }, `${member.name} is now ${role === 'admin' ? 'an admin' : 'a member'}.`)
  }

  async function makeLink(member: WorkspaceMember) {
    if (!window.confirm(`Create a password reset link for ${member.name}? First make sure the request really came from them. Whoever opens the link can take over the account.`)) return
    setReset(null)
    const link = await change('POST', path(member.id) + '/password-reset', undefined, 'Reset link created.')
    if (link) setReset({ name: member.name, ...link as { url: string; expiresAt: string } })
  }

  return <div className="members-page">
    <div className="members-intro">
      <p>{data.canManage ? 'Admins can read every project, invite people and manage members.' : 'People in this workspace. Ask an admin to change access.'}</p>
      {data.canManage && <button type="button" disabled={busy} onClick={onInvite}>Invite people</button>}
    </div>
    {status}
    {reset && <ResetLink key={reset.url} {...reset} onDone={() => setReset(null)} />}
    <ul className="member-list" aria-label="Members">
      {active.map(member => <PersonRow key={member.id} person={member} you={member.id === userId}
        note={member.projects && projectNames(member.projects)}>
        {data.canManage && member.id !== userId ? <>
          <select aria-label={'Role for ' + member.name} disabled={busy} value={member.role} onChange={event => setRole(member, event.target.value)}>
            <option value="member">Member</option><option value="admin">Admin</option>
          </select>
          {member.canReset && <CanvasAction icon="key" label={'Reset password for ' + member.name} disabled={busy} onClick={() => void makeLink(member)} />}
          <button type="button" disabled={busy} aria-label={'Deactivate ' + member.name} onClick={() => {
            if (window.confirm(`Deactivate ${member.name}? They are signed out everywhere and their tokens and SSH keys stop working for good. Their work stays, and you can reactivate them later.`)) {
              void change('PATCH', path(member.id), { active: false }, `${member.name} is deactivated.`)
            }
          }}>Deactivate</button>
        </> : <span>{member.role === 'admin' ? 'Admin' : 'Member'}</span>}
      </PersonRow>)}
    </ul>
    {inactive.length > 0 && <>
      <h3>Deactivated</h3>
      <ul className="member-list" aria-label="Deactivated members">
        {inactive.map(member => returning === member.id
          ? <Reactivate key={member.id} member={member} busy={busy} onCancel={() => setReturning(null)} onConfirm={projects => {
            void change('PATCH', path(member.id), { active: true, projects }, `${member.name} is active again.`).then(ok => { if (ok) setReturning(null) })
          }} />
          : <PersonRow key={member.id} person={member} you={false}>
            <button type="button" disabled={busy} aria-label={'Reactivate ' + member.name} onClick={() => setReturning(member.id)}>Reactivate</button>
          </PersonRow>)}
      </ul>
    </>}
  </div>
}

function ProjectAccess({ projectId, invite, ...props }: PageProps & { projectId: string; invite?: boolean }) {
  const url = `/api/projects/${projectId}/members`
  const { data, change, status, pending } = useMembers<{ canManage: boolean; members: ProjectMember[]; others: Person[] }>(url, props)
  const invites = useRef<HTMLElement>(null)
  const ready = !!data
  useEffect(() => {
    if (!ready || !invite) return
    invites.current?.scrollIntoView({ block: 'nearest' })
    invites.current?.querySelector('select')?.focus({ preventScroll: true })
  }, [ready, invite])
  if (!data) return pending
  const { busy, userId } = props
  const path = (id: string) => `${url}/${encodeURIComponent(id)}`
  const word = (role: Role | null) => role === 'edit' ? 'Edit' : 'View'

  function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget), person = data?.others.find(item => item.id === form.get('person'))
    if (person) void change('PUT', path(person.id), { role: form.get('role') }, `${person.name} can open this project now.`)
  }

  return <>
    {status}
    <ul className="member-list" aria-label="Project members">
      {data.members.map(member => <PersonRow key={member.id} person={member} you={member.id === userId}
        note={member.admin ? 'Workspace admin, can always view' : undefined}>
        {data.canManage ? <>
          <select aria-label={'Access for ' + member.name} disabled={busy} value={member.role ?? 'view'}
            onChange={event => void change('PUT', path(member.id), { role: event.target.value }, `${member.name} has ${word(event.target.value as Role)} access.`)}>
            <option value="view">View</option><option value="edit">Edit</option>
          </select>
          {!member.admin && <CanvasAction icon="trash" label={'Remove ' + member.name} disabled={busy} onClick={() => {
            if (window.confirm(`Remove ${member.name} from this project? They lose access at once. Their work stays.`)) {
              void change('DELETE', path(member.id), undefined, `${member.name} is removed from this project.`)
            }
          }} />}
        </> : <span>{word(member.role)}</span>}
      </PersonRow>)}
    </ul>
    {data.canManage && data.others.length > 0 && <form className="member-add" onSubmit={add}>
      <h3>Add someone from the workspace</h3>
      <div>
        <select name="person" aria-label="Person" disabled={busy}>
          {data.others.map(person => <option key={person.id} value={person.id}>{person.name} ({person.email})</option>)}
        </select>
        <select name="role" aria-label="Access" disabled={busy}><option value="view">View</option><option value="edit">Edit</option></select>
        <button type="submit" disabled={busy}>Add</button>
      </div>
    </form>}
    {data.canManage && <section ref={invites}>
      <h3>Invite someone new</h3>
      <ProjectInviteForm projectId={projectId} onSessionExpired={props.onSessionExpired} />
    </section>}
  </>
}

export function ProjectMembers({ projectId, invite, onProject, ...props }: PageProps & { projectId?: string; invite?: boolean; onProject: (id: string) => void }) {
  const { data, pending } = useMembers<{ projects: { id: string; name: string }[] }>('/api/projects', props)
  if (!data) return pending
  const current = data.projects.find(project => project.id === projectId) ?? data.projects[0]
  if (!current) return <p>You have no projects yet.</p>
  return <div className="members-page">
    <label className="members-project">Project
      <select value={current.id} disabled={props.busy} onChange={event => onProject(event.target.value)}>
        {data.projects.map(project => <option key={project.id} value={project.id}>{project.name}</option>)}
      </select>
    </label>
    <ProjectAccess key={current.id} projectId={current.id} invite={invite} {...props} />
  </div>
}
