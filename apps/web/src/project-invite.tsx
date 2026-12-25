import { useEffect, useState, type FormEvent } from 'react'

type Invite = {
  id: string
  role: 'view' | 'edit'
  expiresAt: string
}
type InviteLink = Invite & { url: string }
type InviteChange = { kind: 'generate'; role: FormDataEntryValue | null }
  | { kind: 'revoke' | 'replace'; inviteId: string }

function InviteExpiry({ invite }: { invite: Invite }) {
  return (
    <>
      {invite.role === 'edit' ? 'Edit' : 'View'} link · Expires{' '}
      <time dateTime={invite.expiresAt}>{new Date(invite.expiresAt).toLocaleString()}</time>
    </>
  )
}

export function ProjectInviteForm({ projectId, onSessionExpired }: {
  projectId: string
  onSessionExpired: () => void
}) {
  const endpoint = `/api/projects/${projectId}/invites`
  const [invite, setInvite] = useState<InviteLink | null>(null)
  const [invites, setInvites] = useState<Invite[] | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [loadFailed, setLoadFailed] = useState(false)
  const [pending, setPending] = useState<InviteChange['kind'] | null>(null)
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')

  useEffect(() => {
    const request = new AbortController()

    async function loadInvites() {
      try {
        const response = await fetch(endpoint, { signal: request.signal })
        if (request.signal.aborted) return
        if (response.status === 401) {
          onSessionExpired()
          return
        }
        if (!response.ok) throw new Error('Invite list request failed')

        const data: { invites: Invite[] } = await response.json()
        if (!request.signal.aborted) setInvites(data.invites)
      } catch {
        if (!request.signal.aborted) setLoadFailed(true)
      }
    }

    void loadInvites()
    return () => request.abort()
  }, [endpoint, attempt, onSessionExpired])

  function refreshInvites() {
    setInvites(null)
    setLoadFailed(false)
    setAttempt((current) => current + 1)
  }

  async function changeInvite(change: InviteChange) {
    setPending(change.kind)
    setError('')
    setStatus('')

    try {
      const target = change.kind === 'generate' ? endpoint : `${endpoint}/${change.inviteId}`
      const response = await fetch(change.kind === 'replace' ? target + '/replace' : target, {
        method: change.kind === 'revoke' ? 'DELETE' : 'POST',
        ...(change.kind === 'generate' && {
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ role: change.role }),
        }),
      })
      if (response.status === 401) {
        onSessionExpired()
        return
      }
      if (response.status === 404 && change.kind !== 'generate') {
        setInvite((current) => current?.id === change.inviteId ? null : current)
        setError('This invite is no longer available.')
        refreshInvites()
        return
      }
      if (!response.ok) throw new Error('Invite change failed')

      if (change.kind === 'revoke') {
        setInvite((current) => current?.id === change.inviteId ? null : current)
        setStatus('Invite revoked.')
      } else {
        setInvite(await response.json())
        if (change.kind === 'replace') setStatus('Invite replaced. Copy the new link.')
      }
      refreshInvites()
    } catch {
      setError(`Couldn’t ${change.kind} the invite link. Try again.`)
    } finally {
      setPending(null)
    }
  }

  function generateInvite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void changeInvite({ kind: 'generate', role: new FormData(event.currentTarget).get('role') })
  }

  async function copyLink() {
    if (!invite) return

    try {
      await navigator.clipboard.writeText(invite.url)
      setStatus('Link copied.')
    } catch {
      setStatus('Select and copy the link from the field.')
    }
  }

  return (
    <div className="project-invite">
      <form onSubmit={generateInvite}>
        <div className="project-form-fields">
          <div className="project-invite-field">
            <label htmlFor={`invite-role-${projectId}`}>Access</label>
            <select id={`invite-role-${projectId}`} name="role" defaultValue="view" disabled={pending !== null}>
              <option value="view">View</option>
              <option value="edit">Edit</option>
            </select>
          </div>
          <button type="submit" disabled={pending !== null}>
            {pending === 'generate' ? 'Generating…' : 'Generate invite link'}
          </button>
        </div>
      </form>
      {error && <p role="alert">{error}</p>}
      {invite && (
        <div className="project-invite-result">
          <p role="status"><InviteExpiry invite={invite} /></p>
          <div className="project-form-fields">
            <label className="project-invite-field">
              Invite link
              <input value={invite.url} readOnly onFocus={(event) => event.currentTarget.select()} />
            </label>
            <button type="button" disabled={pending !== null} onClick={copyLink}>Copy link</button>
          </div>
        </div>
      )}
      {status && <p role="status">{status}</p>}
      <h4 className="project-invite-heading">Active invites</h4>
      {loadFailed ? (
        <>
          <p role="alert">Couldn’t load active invites.</p>
          <button type="button" onClick={refreshInvites}>Try again</button>
        </>
      ) : !invites ? (
        <p role="status">Loading invites…</p>
      ) : invites.length === 0 ? (
        <p>No active invites.</p>
      ) : (
        <ul className="project-invite-list" aria-label="Active invites">
          {invites.map((active) => (
            <li key={active.id}>
              <span><InviteExpiry invite={active} /></span>
              <div className="project-invite-actions">
                <button type="button" disabled={pending !== null} onClick={() => changeInvite({ kind: 'revoke', inviteId: active.id })}>
                  Revoke
                </button>
                <button type="button" disabled={pending !== null} onClick={() => changeInvite({ kind: 'replace', inviteId: active.id })}>
                  Replace
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
