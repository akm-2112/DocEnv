import { useEffect, useState, type FormEvent } from 'react'
import { CanvasAction } from './canvas-action'

type Props = {
  busy: boolean
  setBusy: (busy: boolean) => void
  onSessionExpired: () => void
}
type Project = { id: string; name: string; canEdit: boolean }
type Token = {
  id: string
  name: string
  projects: { projectId: string; scope: 'read' | 'write' }[]
  expiresAt: string
  expired: boolean
}
type Policy = { policy: string; documents: { id: string; title: string; policy: string }[] }

function useSettings<T>(url: string, onSessionExpired: () => void) {
  const [data, setData] = useState<T>()
  const [error, setError] = useState('')
  useEffect(() => {
    const request = new AbortController()
    async function load() {
      const response = await fetch(url, { signal: request.signal })
      if (response.status === 401) return onSessionExpired()
      if (!response.ok) throw new Error()
      const settings = await response.json()
      if (!request.signal.aborted) setData(settings)
    }
    load().catch(() => { if (!request.signal.aborted) setError('Couldn’t load settings. Reopen this dialog to retry.') })
    return () => request.abort()
  }, [url, onSessionExpired])
  return { data, setData, error, setError }
}

const endpoint = '/api/personal-access-tokens'

export function PersonalTokens({ projects, busy, setBusy, onSessionExpired }: Props & { projects: Project[] }) {
  const { data, setData, error, setError } = useSettings<{ tokens: Token[] }>(endpoint, onSessionExpired)
  const [creating, setCreating] = useState(false)
  const [secret, setSecret] = useState('')
  const [copied, setCopied] = useState(false)
  const [scopes, setScopes] = useState<Record<string, string>>({})
  const selected = projects.filter(project => scopes[project.id])

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || !data || !selected.length) return
    const form = new FormData(event.currentTarget)
    setBusy(true)
    setError('')
    try {
      const response = await fetch(endpoint, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: form.get('name'), days: Number(form.get('days')),
          projects: selected.map(({ id }) => ({ projectId: id, scope: scopes[id] })),
        }),
      })
      if (response.status === 401) return onSessionExpired()
      if (!response.ok) throw new Error()
      const { secret, ...token } = await response.json()
      setData({ tokens: [token, ...data.tokens] })
      setSecret(secret)
      setCopied(false)
      setCreating(false)
    } catch {
      setError('Couldn’t create this token. Check the name and your project access.')
    } finally { setBusy(false) }
  }

  async function revoke(token: Token) {
    if (!data || busy || !window.confirm('Revoke “' + token.name + '”? Clients using it will lose access immediately.')) return
    setBusy(true)
    setError('')
    try {
      const response = await fetch(endpoint + '/' + token.id, { method: 'DELETE' })
      if (response.status === 401) return onSessionExpired()
      if (!response.ok && response.status !== 404) throw new Error()
      setData({ tokens: data.tokens.filter(item => item.id !== token.id) })
    } catch {
      setError('Couldn’t revoke this token. Try again.')
    } finally { setBusy(false) }
  }

  if (!data) return <p role="status">{error || 'Loading tokens…'}</p>
  return <div className="ai-settings">
    {secret ? <>
      <strong>Copy your token now</strong>
      <p>This is the only time it will be shown. Store it in a credential manager and keep it out of Git.</p>
      <input aria-label="New personal access token" readOnly value={secret} onFocus={event => event.target.select()} />
      <footer>
        <button onClick={async () => {
          try { await navigator.clipboard.writeText(secret); setCopied(true); setError('') }
          catch { setError('Select the token and copy it manually.') }
        }}>{copied ? 'Copied' : 'Copy token'}</button>
        <button className="primary-action" onClick={() => { setSecret(''); setError('') }}>Done</button>
      </footer>
    </> : creating ? <form className="project-form" onSubmit={create}>
      <label>Token name<input name="name" placeholder="My development machine" required maxLength={80} autoFocus disabled={busy} /></label>
      <label>Expires in<select name="days" defaultValue="30" disabled={busy}>
        {[7, 30, 90, 365].map(days => <option key={days} value={days}>{days} days</option>)}
      </select></label>
      <div>
        <strong>Project access</strong>
        <p>Choose at least one project. Write access lets agents update sections directly where the AI policy allows it.</p>
        <div className="ai-list">
          {projects.map(project => <label className="ai-row" key={project.id}>
            <span>{project.name}</span>
            <select disabled={busy} value={scopes[project.id] || ''} onChange={event => setScopes({ ...scopes, [project.id]: event.target.value })}>
              <option value="">No access</option>
              <option value="read">Read only</option>
              {project.canEdit && <option value="write">Read and write</option>}
            </select>
          </label>)}
        </div>
      </div>
      <footer>
        <button type="button" disabled={busy} onClick={() => { setCreating(false); setError('') }}>Cancel</button>
        <button className="primary-action" disabled={busy || !selected.length}>Generate token</button>
      </footer>
    </form> : <>
      <p>Connect a tool to selected projects. Tokens follow your current access and cannot manage permissions or restore revisions.</p>
      {!data.tokens.length && <strong>No personal tokens yet</strong>}
      <div className="ai-list">
        {data.tokens.map(token => <div className="ai-row" key={token.id}>
          <span><strong>{token.name}</strong>
            <small>{token.expired ? 'Expired' : 'Expires'} {new Date(token.expiresAt).toLocaleDateString()}</small>
            {token.projects.map(item => <small key={item.projectId}>
              {projects.find(p => p.id === item.projectId)?.name ?? 'Unavailable project'} · {item.scope === 'write' ? 'Read and write' : 'Read only'}
            </small>)}
          </span>
          <CanvasAction icon="trash" label={'Revoke ' + token.name} disabled={busy} onClick={() => revoke(token)} />
        </div>)}
      </div>
      <footer><button className="primary-action" disabled={!projects.length || busy}
        onClick={() => { setCreating(true); setScopes({}); setError('') }}>New token</button></footer>
    </>}
    {error && <p role="alert">{error}</p>}
  </div>
}

export function AiPermissions({ projectId, busy, setBusy, onSessionExpired }: Props & { projectId: string }) {
  const url = '/api/projects/' + projectId + '/ai-policy'
  const { data, setData, error, setError } = useSettings<Policy>(url, onSessionExpired)
  const [message, setMessage] = useState('')
  async function change(policy: string, documentId?: string) {
    if (!data || busy) return
    setBusy(true)
    setError('')
    setMessage('')
    try {
      const response = await fetch(url, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ policy, documentId }),
      })
      if (response.status === 401) return onSessionExpired()
      if (!response.ok) throw new Error()
      setData(documentId ? { ...data, documents: data.documents.map(doc => doc.id === documentId ? { ...doc, policy } : doc) }
        : { ...data, policy })
      setMessage('Saved')
    } catch {
      setError('Couldn’t save permissions. Try again.')
    } finally { setBusy(false) }
  }
  if (!data) return <p role="status">{error || 'Loading permissions…'}</p>
  return <div className="ai-settings">
    <p>Direct allows section updates when both the person and token have write access. Read-only blocks AI updates. Human editing stays unchanged.</p>
    <label className="ai-row"><strong>Project policy</strong>
      <select disabled={busy} value={data.policy} onChange={event => change(event.target.value)}>
        <option value="direct">Direct</option><option value="read-only">Read only</option>
      </select>
    </label>
    <strong>Document overrides</strong>
    {!data.documents.length && <p>No documents yet.</p>}
    <div className="ai-list">
      {data.documents.map(doc => <label key={doc.id} className="ai-row">
        <span>{doc.title}</span>
        <select disabled={busy} value={doc.policy} onChange={event => change(event.target.value, doc.id)}>
          <option value="inherit">Inherit project</option><option value="read-only">Read only</option>
        </select>
      </label>)}
    </div>
    {error ? <p role="alert">{error}</p> : <p role="status">{busy ? 'Saving…' : message}</p>}
  </div>
}
