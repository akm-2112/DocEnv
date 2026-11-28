import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Workspace } from './workspace'

type User = { name: string }
type SessionState =
  | { status: 'loading' | 'error' | 'signed-out' }
  | { status: 'signed-in'; user: User }
type InviteState =
  | { status: 'pending'; token: string }
  | { status: 'invalid' | 'unavailable' | 'accepted' }

function readInvite(): InviteState | null {
  if (window.location.pathname !== '/invite') return null

  const token = new URLSearchParams(window.location.hash.slice(1)).get('token')
  return token && /^[a-zA-Z0-9_-]{43}$/.test(token)
    ? { status: 'pending', token }
    : { status: 'invalid' }
}

function postAuth(path: 'sign-in/email' | 'sign-out', body: Record<string, string>) {
  return fetch('/api/auth/' + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

export function SessionGate() {
  const [session, setSession] = useState<SessionState>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const [pending, setPending] = useState(false)
  const [message, setMessage] = useState('')
  const [invite, setInvite] = useState(readInvite)
  const unusableInvite = invite?.status === 'invalid' || invite?.status === 'unavailable'
  const clearSession = useCallback(() => {
    setSession({ status: 'signed-out' })
    setInvite((current) => current?.status === 'accepted' ? null : current)
  }, [])

  useEffect(() => {
    const request = new AbortController()

    async function checkSession() {
      try {
        const response = await fetch('/api/auth/get-session', { signal: request.signal })
        if (!response.ok) throw new Error('Session request failed')
        const data: { user: User } | null = await response.json()
        if (!request.signal.aborted) {
          setSession(data?.user ? { status: 'signed-in', user: data.user } : { status: 'signed-out' })
        }
      } catch {
        if (!request.signal.aborted) setSession({ status: 'error' })
      }
    }

    void checkSession()
    return () => request.abort()
  }, [attempt])

  function retrySession() {
    setMessage('')
    setSession({ status: 'loading' })
    setAttempt((current) => current + 1)
  }

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    setPending(true)
    setMessage('')
    try {
      const response = await postAuth('sign-in/email', {
        email: String(fields.get('email')).trim(),
        password: String(fields.get('password')),
      })
      if (response.ok) retrySession()
      else if (response.status === 401) setMessage('Email or password is incorrect.')
      else setMessage('Couldn’t sign in. Try again.')
    } catch {
      setMessage('Couldn’t sign in. Try again.')
    } finally {
      setPending(false)
    }
  }

  async function signOut() {
    setMessage('')
    setPending(true)
    try {
      const response = await postAuth('sign-out', {})
      if (response.ok || response.status === 401) clearSession()
      else setMessage('Couldn’t sign out. Try again.')
    } catch {
      setMessage('Couldn’t sign out. Try again.')
    } finally {
      setPending(false)
    }
  }

  async function acceptInvite() {
    if (invite?.status !== 'pending') return

    setMessage('')
    setPending(true)
    try {
      const response = await fetch('/api/invites/redeem', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: invite.token }),
      })

      if (response.ok) {
        window.history.replaceState(null, '', '/')
        setInvite({ status: 'accepted' })
      } else if (response.status === 401) {
        clearSession()
      } else if (response.status === 400) {
        setInvite({ status: 'invalid' })
      } else if (response.status === 404) {
        setInvite({ status: 'unavailable' })
      } else {
        throw new Error('Invite request failed')
      }
    } catch {
      setMessage('Couldn’t accept the invite. Try again.')
    } finally {
      setPending(false)
    }
  }

  return (
    <>
      <header className="workspace-header">
        <div className="container header-content">
          <span>DocEnv</span>
          {session.status === 'signed-in' && (
            <div className="account">
              <span>{session.user.name}</span>
              <button type="button" disabled={pending} onClick={signOut}>Sign out</button>
            </div>
          )}
        </div>
      </header>
      <main className="container">
        {message && <p role="alert">{message}</p>}
        {session.status === 'loading' && <p role="status">Checking session…</p>}
        {session.status === 'error' && (
          <div className="state">
            <p role="alert">Couldn’t check your session.</p>
            <button type="button" onClick={retrySession}>Try again</button>
          </div>
        )}
        {unusableInvite && (
          <section className="state">
            <h1>Project invitation</h1>
            <p role="alert">
              {invite.status === 'invalid' ? 'This invite link is invalid.' : 'This invite is no longer available.'}
            </p>
            <a href="/">Go to workspace</a>
          </section>
        )}
        {session.status === 'signed-out' && !unusableInvite && (
          <form className="state sign-in" onSubmit={signIn}>
            <h1>Sign in</h1>
            {invite?.status === 'pending' && <p>Sign in to accept the project invitation.</p>}
            <label>Email<input name="email" type="email" autoComplete="username" required /></label>
            <label>Password<input name="password" type="password" autoComplete="current-password" required /></label>
            <button type="submit" disabled={pending}>{pending ? 'Signing in…' : 'Sign in'}</button>
          </form>
        )}
        {session.status === 'signed-in' && invite?.status === 'pending' && (
          <section className="state">
            <h1>Project invitation</h1>
            <p>You’re signed in as {session.user.name}.</p>
            <button type="button" disabled={pending} onClick={acceptInvite}>
              {pending ? 'Accepting…' : 'Accept invite'}
            </button>
          </section>
        )}
        {session.status === 'signed-in' && (!invite || invite.status === 'accepted') && (
          <>
            {invite?.status === 'accepted' && <p role="status">Project invitation accepted.</p>}
            <Workspace onSessionExpired={clearSession} />
          </>
        )}
      </main>
    </>
  )
}
