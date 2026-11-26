import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Workspace } from './workspace'

type User = { name: string }
type SessionState =
  | { status: 'loading' | 'error' | 'signed-out' }
  | { status: 'signed-in'; user: User }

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
  const clearSession = useCallback(() => setSession({ status: 'signed-out' }), [])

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
        {session.status === 'signed-out' && (
          <form className="state sign-in" onSubmit={signIn}>
            <h1>Sign in</h1>
            <label>Email<input name="email" type="email" autoComplete="username" required /></label>
            <label>Password<input name="password" type="password" autoComplete="current-password" required /></label>
            <button type="submit" disabled={pending}>{pending ? 'Signing in…' : 'Sign in'}</button>
          </form>
        )}
        {session.status === 'signed-in' && <Workspace onSessionExpired={clearSession} />}
      </main>
    </>
  )
}
