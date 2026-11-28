import { useState, type FormEvent } from 'react'

type ProjectInvite = {
  role: 'view' | 'edit'
  expiresAt: string
  url: string
}

export function ProjectInviteForm({ projectId, onSessionExpired }: {
  projectId: string
  onSessionExpired: () => void
}) {
  const [invite, setInvite] = useState<ProjectInvite | null>(null)
  const [generating, setGenerating] = useState(false)
  const [error, setError] = useState('')
  const [copyStatus, setCopyStatus] = useState('')

  async function generateInvite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const role = new FormData(event.currentTarget).get('role')
    setGenerating(true)
    setError('')
    setCopyStatus('')

    try {
      const response = await fetch(`/api/projects/${projectId}/invites`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role }),
      })
      if (response.status === 401) {
        onSessionExpired()
        return
      }
      if (!response.ok) throw new Error('Invite generation failed')

      setInvite(await response.json())
    } catch {
      setError('Couldn’t generate the invite link. Try again.')
    } finally {
      setGenerating(false)
    }
  }

  async function copyLink() {
    if (!invite) return

    try {
      await navigator.clipboard.writeText(invite.url)
      setCopyStatus('Link copied.')
    } catch {
      setCopyStatus('Select and copy the link from the field.')
    }
  }

  return (
    <div className="project-invite">
      <form onSubmit={generateInvite}>
        <div className="project-form-fields">
          <div className="project-invite-field">
            <label htmlFor={`invite-role-${projectId}`}>Access</label>
            <select id={`invite-role-${projectId}`} name="role" defaultValue="view" disabled={generating}>
              <option value="view">View</option>
              <option value="edit">Edit</option>
            </select>
          </div>
          <button type="submit" disabled={generating}>
            {generating ? 'Generating…' : 'Generate invite link'}
          </button>
        </div>
        {error && <p role="alert">{error}</p>}
      </form>
      {invite && (
        <div className="project-invite-result">
          <p role="status">
            {invite.role === 'edit' ? 'Edit' : 'View'} link · Expires{' '}
            <time dateTime={invite.expiresAt}>{new Date(invite.expiresAt).toLocaleString()}</time>
          </p>
          <div className="project-form-fields">
            <label className="project-invite-field">
              Invite link
              <input value={invite.url} readOnly onFocus={(event) => event.currentTarget.select()} />
            </label>
            <button type="button" disabled={generating} onClick={copyLink}>Copy link</button>
          </div>
          {copyStatus && <p role="status">{copyStatus}</p>}
        </div>
      )}
    </div>
  )
}
