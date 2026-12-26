import { useEffect, useState, type FormEvent } from 'react'
import { CanvasAction } from './canvas-action'
import { DeveloperSetup } from './developer-setup'

type Props = {
  busy: boolean
  setBusy: (busy: boolean) => void
  onSessionExpired: () => void
}
type Project = { id: string; name: string; canEdit: boolean }
type Token = {
  id: string
  name: string
  projects: { projectId: string; scope: 'none' | 'read' | 'write'; publish: boolean }[]
  expiresAt: string
  expired: boolean
  lastUsedAt: string | null
  fingerprint?: string
}
type Policy = { policy: string; documents: { id: string; title: string; policy: string }[] }

function useSettings<T>(url: string, onSessionExpired: () => void, userId?: string) {
  const [data, setData] = useState<T>()
  const [error, setError] = useState('')
  useEffect(() => {
    const request = new AbortController()
    async function load() {
      const response = await fetch(url, { signal: request.signal, headers: userId ? { 'X-DocEnv-User': userId } : {} })
      if (response.status === 401) return onSessionExpired()
      if (!response.ok) throw new Error()
      const settings = await response.json()
      if (!request.signal.aborted) setData(settings)
    }
    load().catch(() => { if (!request.signal.aborted) setError('Couldn’t load settings. Close this window and open it again.') })
    return () => request.abort()
  }, [url, userId, onSessionExpired])
  return { data, setData, error, setError }
}

const endpoint = '/api/personal-access-tokens'

const day = (value: string) => new Date(value).toLocaleDateString(undefined, { dateStyle: 'medium' })

export function DeveloperPage({ userId, busy, setBusy, secret, setSecret, onSessionExpired }: Props & {
  userId: string
  secret: string
  setSecret: (secret: string) => void
}) {
  const { data, setData, error, setError } = useSettings<{ tokens: Token[] }>(endpoint, onSessionExpired, userId)
  const { data: list, error: listError } = useSettings<{ projects: Project[] }>('/api/projects', onSessionExpired, userId)
  const projects = list?.projects ?? []
  const [creating, setCreating] = useState<'token' | 'ssh' | null>(null)
  const ssh = creating === 'ssh'
  const [copied, setCopied] = useState(false)
  const [scopes, setScopes] = useState<Record<string, string>>({})
  const [publish, setPublish] = useState<Record<string, boolean>>({})
  const selected = projects.filter(project => scopes[project.id])

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || !data || !selected.length) return
    const form = new FormData(event.currentTarget)
    const key = String(form.get('publicKey') ?? '').trim()
    if (ssh && !/^ssh-ed25519[ \t]+[A-Za-z0-9+/]{68}(?:[ \t]+[^\r\n]*)?$/.test(key)) {
      return setError('Paste an Ed25519 public key from a .pub file.')
    }
    setBusy(true)
    setError('')
    try {
      const response = await fetch(endpoint, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'X-DocEnv-User': userId },
        body: JSON.stringify({
          publicKey: ssh ? 'ssh-ed25519 ' + key.split(/\s+/)[1] : undefined,
          name: form.get('name'), days: Number(form.get('days')),
          projects: selected.map(({ id }) => ({ projectId: id, scope: scopes[id], publish: !!publish[id] })),
        }),
      })
      if (response.status === 401) return onSessionExpired()
      if (response.status === 409 && ssh) return setError('This key is already registered.')
      if (!response.ok) throw new Error()
      const { secret, ...token } = await response.json()
      setData({ tokens: [token, ...data.tokens] })
      setSecret(secret ?? '')
      setCopied(false)
      setCreating(null)
    } catch {
      setError(ssh ? 'Couldn’t register this key. Check the key and project access.' : 'Couldn’t create this token. Check the name and your project access.')
    } finally { setBusy(false) }
  }

  async function revoke(token: Token) {
    if (!data || busy || !window.confirm('Revoke “' + token.name + '”? Clients using it will lose access immediately.')) return
    setBusy(true)
    setError('')
    try {
      const response = await fetch(endpoint + '/' + token.id, { method: 'DELETE', headers: { 'X-DocEnv-User': userId } })
      if (response.status === 401) return onSessionExpired()
      if (!response.ok && response.status !== 404) throw new Error()
      setData({ tokens: data.tokens.filter(item => item.id !== token.id) })
    } catch {
      setError('Couldn’t revoke access. Try again.')
    } finally { setBusy(false) }
  }

  if (!data || !list) return <p role="status">{error || listError || 'Loading credentials…'}</p>
  return <div className="ai-settings">
    {secret ? <>
      <strong>Copy your token now</strong>
      <p>This is the only time it will be shown. Store it in a credential manager and keep it out of Git.</p>
      <input aria-label="New personal access token" readOnly value={secret} onFocus={event => event.target.select()} />
      <footer>
        <button type="button" onClick={async () => {
          try { await navigator.clipboard.writeText(secret); setCopied(true); setError('') }
          catch { setError('Select the token and copy it manually.') }
        }}>{copied ? 'Copied' : 'Copy token'}</button>
        <button className="primary-action" onClick={() => { setSecret(''); setError('') }}>Done</button>
      </footer>
    </> : creating ? <form className="project-form" onSubmit={create}>
      <label>{ssh ? 'SSH key name' : 'Token name'}<input name="name" placeholder="My development machine" required maxLength={80} autoFocus disabled={busy} /></label>
      {ssh && <label>SSH public key
        <input name="publicKey" placeholder="ssh-ed25519 AAAA…" required maxLength={1024} autoComplete="off" disabled={busy} />
        <small>Paste only the contents of your Ed25519 .pub file. Each login lasts up to one hour.</small>
      </label>}
      <label>Expires in<select name="days" defaultValue="90" disabled={busy}>
        {[7, 30, 90, 180, 365].map(days => <option key={days} value={days}>{days} days</option>)}
      </select></label>
      <div>
        <strong>Project access</strong>
        <p>Each selected project allows Git preview. Choose agent access separately from publishing. Publishing applies to all repositories in the project.</p>
        <div className="ai-list">
          {projects.map(project => <div className="ai-row credential-row" key={project.id}>
            <span>{project.name}</span>
            <div>
              <select aria-label={'Access for ' + project.name} disabled={busy} value={scopes[project.id] || ''} onChange={event => {
                const scope = event.target.value
                setScopes({ ...scopes, [project.id]: scope })
                if (!scope) setPublish({ ...publish, [project.id]: false })
              }}>
                <option value="">No access</option>
                <option value="none">Git only</option>
                <option value="read">AI read</option>
                {project.canEdit && <option value="write">AI read and write</option>}
              </select>
              {project.canEdit && scopes[project.id] && <label>
                <input type="checkbox" aria-label={'Publish for ' + project.name} disabled={busy}
                  checked={!!publish[project.id]} onChange={event => setPublish({ ...publish, [project.id]: event.target.checked })} />
                Publish from Git
              </label>}
            </div>
          </div>)}
        </div>
      </div>
      <footer>
        <button type="button" disabled={busy} onClick={() => { setCreating(null); setError('') }}>Cancel</button>
        <button className="primary-action" disabled={busy || !selected.length}>{ssh ? 'Register key' : 'Generate token'}</button>
      </footer>
    </form> : <>
      <p>Connect a tool to selected projects. Tokens and SSH keys follow your current access and cannot manage permissions or restore revisions.</p>
      {!data.tokens.length && <strong>No tokens or SSH keys yet</strong>}
      <div className="ai-list">
        {data.tokens.map(token => <div className="ai-row" key={token.id}>
          <span><strong>{token.name}</strong>
            {token.fingerprint && <small>SSH · {token.fingerprint}</small>}
            <small>{token.expired ? 'Expired' : 'Expires'} {day(token.expiresAt)} · {token.lastUsedAt ? `Last used ${day(token.lastUsedAt)}` : 'Never used'}</small>
            {token.projects.map(item => <small key={item.projectId}>
              {projects.find(p => p.id === item.projectId)?.name ?? 'Unavailable project'} · {item.scope === 'write' ? 'AI read and write' : item.scope === 'read' ? 'AI read' : 'No AI access'} · {item.publish ? 'Git publish' : 'Git preview only'}
            </small>)}
          </span>
          <CanvasAction icon="trash" label={'Revoke ' + token.name} disabled={busy} onClick={() => revoke(token)} />
        </div>)}
      </div>
      <footer>
        <button disabled={!projects.length || busy}
          onClick={() => { setCreating('ssh'); setScopes({}); setPublish({}); setError('') }}>Add SSH key</button>
        <button className="primary-action" disabled={!projects.length || busy}
          onClick={() => { setCreating('token'); setScopes({}); setPublish({}); setError('') }}>New token</button>
      </footer>
      {!projects.length && <p>You need access to a project first.</p>}
    </>}
    {error && <p role="alert">{error}</p>}
    {!secret && !creating && <DeveloperSetup />}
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
    <p>Disabled blocks agent reads and writes. Read only allows reads and passage handoff. Direct also permits authorized section updates. These settings do not affect Git sync or human editing.</p>
    <label className="ai-row"><strong>Project policy</strong>
      <select disabled={busy} value={data.policy} onChange={event => change(event.target.value)}>
        <option value="disabled">Disabled</option><option value="read-only">Read only</option><option value="direct">Direct</option>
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
