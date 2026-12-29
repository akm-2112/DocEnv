import { useEffect, useState, type FormEvent } from 'react'

type Link = { status: 'loading' | 'unavailable' | 'error' } | { status: 'ready'; name: string; email: string }

function post(path: 'check' | 'redeem', body: object, signal?: AbortSignal) {
  return fetch('/api/password-resets/' + path, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal,
  })
}

export function ResetPassword({ token, onDone }: { token: string; onDone: (email: string) => void }) {
  const [link, setLink] = useState<Link>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const request = new AbortController()
    post('check', { token }, request.signal).then(async response => {
      if (response.status === 404) return setLink({ status: 'unavailable' })
      if (!response.ok) throw new Error()
      setLink({ status: 'ready', ...await response.json() })
    }).catch(() => { if (!request.signal.aborted) setLink({ status: 'error' }) })
    return () => request.abort()
  }, [token, attempt])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (link.status !== 'ready') return
    const fields = new FormData(event.currentTarget), password = String(fields.get('password'))
    if (password !== fields.get('confirm')) return setError('The passwords don’t match.')
    setPending(true)
    setError('')
    try {
      const response = await post('redeem', { token, password })
      if (response.ok) onDone(link.email)
      else if (response.status === 404) setLink({ status: 'unavailable' })
      else setError(response.status === 400 ? 'Use a password of 12–128 characters.' : 'Couldn’t change the password. Try again.')
    } catch {
      setError('Couldn’t confirm the change. Try again, or sign in with the new password.')
    } finally { setPending(false) }
  }

  if (link.status === 'loading') return <p role="status">Checking the link…</p>
  if (link.status !== 'ready') return <section className="state">
    <h1>Reset password</h1>
    <p role="alert">{link.status === 'error' ? 'Couldn’t check this link.' : 'This link has expired or was already used. Ask a workspace admin for a new one.'}</p>
    {link.status === 'error'
      ? <button type="button" onClick={() => { setLink({ status: 'loading' }); setAttempt(value => value + 1) }}>Try again</button>
      : <a href="/">Go to sign in</a>}
  </section>
  return <form className="state" onSubmit={submit}>
    <h1>Choose a new password</h1>
    <p className="entry-lead">For {link.name} ({link.email}).</p>
    <input type="text" name="username" autoComplete="username" value={link.email} readOnly hidden />
    <label>New password<input name="password" type="password" autoComplete="new-password" minLength={12} maxLength={128} autoFocus required /></label>
    <label>Repeat new password<input name="confirm" type="password" autoComplete="new-password" minLength={12} maxLength={128} required /></label>
    <p className="entry-hint">Use 12–128 characters. This signs you out everywhere and revokes your tokens and SSH keys.</p>
    {error && <p className="entry-notice" role="alert">{error}</p>}
    <button className="primary-action" type="submit" disabled={pending}>{pending ? 'Saving…' : 'Save password'}</button>
  </form>
}
