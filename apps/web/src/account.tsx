import './account.css'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { AppearanceChoices } from './appearance'
import { WorkspaceDialog } from './workspace-dialog'

type Account = { name: string; email: string; joinedAt: string; admin: boolean; otherSessions: number }
type Result = { ok: boolean; text: string } | null

export function initials(name: string) {
  const words = name.trim().split(/\s+/u)
  const letters = [words[0], words.length > 1 ? words[words.length - 1] : '']
  return letters.map(word => Array.from(word)[0] ?? '').join('').toUpperCase() || '?'
}

function Status({ result }: { result: Result }) {
  const line = useRef<HTMLParagraphElement>(null)
  useEffect(() => { if (result) line.current?.scrollIntoView({ block: 'nearest' }) }, [result])
  return <p ref={line} className="account-status" role="status" data-failed={result && !result.ok ? '' : undefined}>{result?.text}</p>
}

export function AccountDialog({ userId, onRenamed, onPasswordChange, onClose, onSessionExpired }: {
  userId: string
  onRenamed: (name: string) => void
  onPasswordChange: (change: Promise<Response | void>) => void
  onClose: () => void
  onSessionExpired: () => void
}) {
  const [account, setAccount] = useState<Account | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [name, setName] = useState('')
  const [busy, setBusy] = useState<'name' | 'password' | 'sessions' | null>(null)
  const [renamed, setRenamed] = useState<Result>(null)
  const [changed, setChanged] = useState<Result>(null)
  const [ended, setEnded] = useState<Result>(null)

  useEffect(() => {
    const request = new AbortController()
    fetch('/api/account', { signal: request.signal, headers: { 'X-DocEnv-User': userId } }).then(async response => {
      if (response.status === 401) return onSessionExpired()
      if (!response.ok) throw new Error('Account request failed')
      const data: Account = await response.json()
      setAccount(data)
      setName(data.name)
      setFailed(false)
    }).catch(() => { if (!request.signal.aborted) setFailed(true) })
    return () => request.abort()
  }, [userId, attempt, onSessionExpired])

  // The header stops a change from reaching a different account signed in from another tab.
  function send(method: string, path: string, body?: object) {
    return fetch('/api/account' + path, {
      method, headers: { 'X-DocEnv-User': userId, ...(body && { 'Content-Type': 'application/json' }) }, body: body && JSON.stringify(body),
    })
  }

  async function act(kind: NonNullable<typeof busy>, show: (result: Result) => void, work: () => Promise<Response>, done: string, fallback: string) {
    setBusy(kind)
    show(null)
    try {
      const response = await work()
      if (response.status === 401) onSessionExpired()
      else if (response.ok) {
        show({ ok: true, text: done })
        return true
      } else {
        const { message } = await response.json().catch(() => ({})) as { message?: string }
        show({ ok: false, text: response.status < 500 && message ? `${message.replace(/\.$/, '')}.` : fallback })
      }
    } catch {
      show({ ok: false, text: fallback })
    } finally {
      setBusy(null)
    }
    return false
  }

  async function rename(event: FormEvent) {
    event.preventDefault()
    const next = name.trim()
    if (!await act('name', setRenamed, () => send('PATCH', '', { name: next }), 'Name saved.', 'Couldn’t save your name. Try again.')) return
    setName(next)
    setAccount(current => current && { ...current, name: next })
    onRenamed(next)
  }

  async function changePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const fields = new FormData(form)
    const [currentPassword, newPassword] = [String(fields.get('current')), String(fields.get('new'))]
    if (newPassword !== fields.get('confirm')) return setChanged({ ok: false, text: 'The new passwords don’t match.' })
    if (!await act('password', setChanged, () => {
      const change = send('POST', '/password', { currentPassword, newPassword })
      onPasswordChange(change.catch(() => {}))
      return change
    }, 'Password changed. Your other devices are signed out.', 'Couldn’t confirm the change. Sign in again to check which password works.')) return
    form.reset()
    setEnded(null)
    setAccount(current => current && { ...current, otherSessions: 0 })
  }

  async function endSessions() {
    if (await act('sessions', setEnded, () => send('DELETE', '/sessions'), 'Your other devices are signed out.', 'Couldn’t sign out your other devices. Try again.')) {
      setAccount(current => current && { ...current, otherSessions: 0 })
    }
  }

  const others = account?.otherSessions ?? 0
  return <div onKeyDown={event => event.stopPropagation()}>
    <WorkspaceDialog title="Account" busy={busy === 'password'} onClose={onClose}>
      {!account ? failed
        ? <p role="alert">Couldn’t load your account. <button type="button" onClick={() => setAttempt(value => value + 1)}>Try again</button></p>
        : <p role="status">Loading…</p>
      : <div className="account-page">
        <section className="account-person">
          <span className="account-initials" aria-hidden="true">{initials(account.name)}</span>
          <div>
            <strong>{account.name}</strong>
            <span>{account.email}</span>
            <span>{account.admin ? 'Workspace admin' : 'Member'} since {new Date(account.joinedAt).toLocaleDateString(undefined, { dateStyle: 'medium' })}</span>
          </div>
        </section>
        <form onSubmit={rename}>
          <label htmlFor="account-name">Display name</label>
          <div className="account-row">
            <input id="account-name" value={name} onChange={event => { setName(event.target.value); setRenamed(null) }} autoComplete="name" maxLength={120} required />
            <button type="submit" disabled={busy !== null || !name.trim() || name.trim() === account.name}>{busy === 'name' ? 'Saving…' : 'Save'}</button>
          </div>
          <Status result={renamed} />
        </form>
        <section>
          <h3>Appearance</h3>
          <AppearanceChoices />
        </section>
        <form onSubmit={changePassword} onChange={() => setChanged(null)}>
          <h3>Change password</h3>
          <input type="text" name="username" autoComplete="username" value={account.email} readOnly hidden />
          <label>Current password<input type="password" name="current" autoComplete="current-password" maxLength={128} required /></label>
          <label>New password<input type="password" name="new" autoComplete="new-password" minLength={12} maxLength={128} aria-describedby="account-password-hint" required /></label>
          <label>Repeat new password<input type="password" name="confirm" autoComplete="new-password" minLength={12} maxLength={128} required /></label>
          <p id="account-password-hint">Use at least 12 characters. This signs out your other devices. Personal tokens and SSH keys keep working.</p>
          <Status result={changed} />
          <button type="submit" disabled={busy !== null}>{busy === 'password' ? 'Changing…' : 'Change password'}</button>
        </form>
        <section>
          <h3>Other devices</h3>
          <p>{others ? `You’re also signed in on ${others} other ${others === 1 ? 'device or browser' : 'devices or browsers'}.` : 'You’re only signed in here.'}</p>
          {others > 0 && <button type="button" disabled={busy !== null} onClick={() => void endSessions()}>{busy === 'sessions' ? 'Signing out…' : 'Sign out other devices'}</button>}
          <Status result={ended} />
        </section>
      </div>}
    </WorkspaceDialog>
  </div>
}
