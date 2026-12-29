import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { Drafts, TabDrafts } from './document-draft'
import { ProjectCanvas } from './project-canvas'
import { AppearanceControl } from './appearance'
import { initials } from './account'
import { ResetPassword } from './reset-password'
import { Settings, type SettingsView } from './settings'
import { Logo } from './logo'
import { Menu } from './menu'
import { Workspace } from './workspace'

type User = { id: string; name: string }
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

function readReset() {
  if (window.location.pathname !== '/reset') return null
  return new URLSearchParams(window.location.hash.slice(1)).get('token') ?? ''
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
  // Most people who open an invite are new here.
  const [creatingAccount, setCreatingAccount] = useState(invite?.status === 'pending')
  const [reset, setReset] = useState(readReset)
  const [email, setEmail] = useState('')
  const projectId = /^\/projects\/([^/]+)\/?$/.exec(window.location.pathname)?.[1]
  const unusableInvite = invite?.status === 'invalid' || invite?.status === 'unavailable'
  const [drafts] = useState(() => new TabDrafts())
  const [settings, setSettings] = useState<SettingsView | null>(null)
  // A password change replaces this browser's session. A request sent just before
  // it can fail, so check the session again before asking anyone to sign in.
  const changingPassword = useRef<Promise<Response | void> | null>(null)
  const clearSession = useCallback(async () => {
    drafts.expire()
    setSession({ status: 'loading' })
    setInvite((current) => current?.status === 'accepted' ? null : current)
    setSettings(null)
    const changed = await changingPassword.current
    if (changed?.ok) setMessage('Password changed.')
    setAttempt((current) => current + 1)
  }, [drafts])

  useEffect(() => {
    // A close can arrive before React has rendered the new save status.
    const warn = (event: BeforeUnloadEvent) => {
      if (drafts.pending || drafts.active?.hasPendingBody?.() || drafts.active?.title) event.preventDefault()
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [drafts])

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

  function finishReset(changed: string) {
    window.history.replaceState(null, '', '/')
    setReset(null)
    setEmail(changed)
    // This browser may have been signed in to the account that just changed.
    retrySession()
    setMessage('Password changed. Sign in with the new one.')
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
      else if (response.status === 403) {
        const refused: { code?: string; address?: string } | null = await response.json().catch(() => null)
        if (refused?.code === 'ACCOUNT_DEACTIVATED') setMessage('This account is deactivated. Ask a workspace admin for access.')
        else if (refused?.code === 'WRONG_ADDRESS') setMessage(`Sign-in doesn’t work at this address. Open ${refused.address} instead.`)
        else setMessage('Couldn’t sign in. Try again.')
      }
      else if (response.status === 429) setMessage('Too many attempts. Wait a few seconds and try again.')
      else setMessage('Couldn’t sign in. Try again.')
    } catch {
      setMessage('Couldn’t sign in. Try again.')
    } finally {
      setPending(false)
    }
  }

  async function signOut() {
    if ((drafts.pending || drafts.active?.capture()) && !window.confirm('Sign out and discard your unsaved changes?')) return
    setMessage('')
    setPending(true)
    try {
      const response = await postAuth('sign-out', {})
      if (response.ok || response.status === 401) {
        drafts.clear()
        setSettings(null)
        setSession({ status: 'signed-out' })
        setInvite((current) => current?.status === 'accepted' ? null : current)
      }
      else setMessage('Couldn’t sign out. Try again.')
    } catch {
      setMessage('Couldn’t sign out. Try again.')
    } finally {
      setPending(false)
    }
  }

  async function markInviteAccepted(response: Response) {
    const { projectId }: { projectId: string } = await response.json()
    window.history.replaceState(null, '', `/projects/${encodeURIComponent(projectId)}`)
    setInvite({ status: 'accepted' })
  }

  function showAccountForm(create: boolean) {
    setMessage('')
    setCreatingAccount(create)
  }

  async function createAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (invite?.status !== 'pending') return

    const fields = new FormData(event.currentTarget)
    const name = String(fields.get('name')).trim()
    const email = String(fields.get('email')).trim().toLowerCase()
    const password = String(fields.get('password'))
    setMessage('')
    setPending(true)
    try {
      const response = await fetch('/api/invites/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: invite.token, name, email, password }),
      })

      if (response.ok) {
        await markInviteAccepted(response)
        setCreatingAccount(false)
        const signInResponse = await postAuth('sign-in/email', { email, password }).catch(() => null)
        if (signInResponse?.ok) retrySession()
        else setMessage('Account created. Sign in to continue.')
      } else if (response.status === 404) {
        setInvite({ status: 'unavailable' })
      } else if (response.status === 409) {
        setCreatingAccount(false)
        setMessage('Sign in with your existing account to accept the invite.')
      } else if (response.status === 400) {
        setMessage('Enter a valid name and email, and a password of 12–128 characters.')
      } else {
        setMessage('Couldn’t create your account. Try again.')
      }
    } catch {
      setMessage('Couldn’t create your account. Try again.')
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
        await markInviteAccepted(response)
      } else if (response.status === 401) {
        setCreatingAccount(false)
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

  const showingProject = !!projectId && session.status === 'signed-in'
  // Pages for one short task, such as signing in, show a single centered card.
  const entry = reset !== null || unusableInvite || session.status === 'signed-out' || invite?.status === 'pending'
  const notice = message && <p className="entry-notice" role="alert">{message}</p>
  const accountControls = (
    <div className="account">
      <AppearanceControl />
      {session.status === 'signed-in' && (
        <>
          <button className="appearance-trigger settings-trigger" type="button" aria-label="Settings" title="Settings"
            aria-haspopup="dialog" onClick={() => setSettings({ page: 'account', projectId })}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"
              strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="12" cy="12" r="3" />
              <path d="M10.3 3h3.4l.5 2.6 1.7 1 2.5-.9 1.7 3-2 1.7v2l2 1.7-1.7 3-2.5-.9-1.7 1-.5 2.6h-3.4l-.5-2.6-1.7-1-2.5.9-1.7-3 2-1.7v-2l-2-1.7 1.7-3 2.5.9 1.7-1Z" />
            </svg>
          </button>
          <Menu className="account-menu" label="Account" trigger={initials(session.user.name).slice(0, 1)}>{() => <>
            <p>Signed in as<strong>{session.user.name}</strong></p>
            <button type="button" disabled={pending} onClick={signOut}>{pending ? 'Signing out…' : 'Sign out'}</button>
          </>}</Menu>
        </>
      )}
    </div>
  )

  return (
    <>
      {!showingProject && (
        <header className="workspace-header">
          <div className="container header-content">
            <Logo />
            {accountControls}
          </div>
        </header>
      )}
      {settings && session.status === 'signed-in' && <Settings view={settings} onView={setSettings} userId={session.user.id}
        onRenamed={name => setSession(current => current.status === 'signed-in' ? { ...current, user: { ...current.user, name } } : current)}
        onPasswordChange={change => {
          changingPassword.current = change
          void change.then(() => { changingPassword.current = null })
        }}
        onClose={() => setSettings(null)} onSessionExpired={clearSession} />}
      <main className={entry ? 'container entry' : showingProject ? 'project-main' : 'container'}>
        {message && !(session.status === 'signed-out' && reset === null && !unusableInvite) && <p role="alert">{message}</p>}
        {reset !== null && <ResetPassword token={reset} onDone={finishReset} />}
        {reset === null && session.status === 'loading' && <p role="status">Checking session…</p>}
        {reset === null && session.status === 'error' && (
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
        {session.status === 'signed-out' && invite?.status === 'pending' && creatingAccount && (
          <form className="state" onSubmit={createAccount}>
            <h1>Create your account</h1>
            <p className="entry-lead">You’re invited to a project. Create an account to join it.</p>
            {notice}
            <label>Name<input name="name" autoComplete="name" maxLength={120} required /></label>
            <label>Email<input name="email" type="email" autoComplete="username" maxLength={254} required /></label>
            <label>Password<input name="password" type="password" autoComplete="new-password" minLength={12} maxLength={128} aria-describedby="new-password-hint" required /></label>
            <p id="new-password-hint" className="entry-hint">Use 12–128 characters.</p>
            <button className="primary-action" type="submit" disabled={pending}>{pending ? 'Creating…' : 'Create account and join'}</button>
            <p className="entry-help">Already have an account? <button type="button" disabled={pending} onClick={() => showAccountForm(false)}>Sign in</button></p>
          </form>
        )}
        {reset === null && session.status === 'signed-out' && !unusableInvite && !creatingAccount && (
          <form className="state" onSubmit={signIn}>
            <h1>Sign in</h1>
            {drafts.pending && <p role="status">Unsaved work is in this tab. Sign in with the same account before closing or refreshing.</p>}
            {invite?.status === 'pending' && <p className="entry-lead">Sign in to accept the project invitation.</p>}
            {notice}
            <label>Email<input name="email" type="email" autoComplete="username" defaultValue={email} required /></label>
            <label>Password<input name="password" type="password" autoComplete="current-password" required /></label>
            <button className="primary-action" type="submit" disabled={pending}>{pending ? 'Signing in…' : 'Sign in'}</button>
            {invite?.status === 'pending' && (
              <p className="entry-help">New to DocEnv? <button type="button" disabled={pending} onClick={() => showAccountForm(true)}>Create account</button></p>
            )}
            <p className="entry-help">Forgot your password? Ask a workspace admin for a reset link.</p>
          </form>
        )}
        {session.status === 'signed-in' && invite?.status === 'pending' && (
          <section className="state">
            <h1>Project invitation</h1>
            <p className="entry-lead">You’re signed in as {session.user.name}.</p>
            <button className="primary-action" type="button" disabled={pending} onClick={acceptInvite}>
              {pending ? 'Accepting…' : 'Accept invite'}
            </button>
          </section>
        )}
        {reset === null && session.status === 'signed-in' && (!invite || invite.status === 'accepted') && (
          <>
            {invite?.status === 'accepted' && <p role="status">Project invitation accepted.</p>}
            {projectId
              ? <Drafts.Provider value={drafts}><ProjectCanvas key={`${session.user.id}/${projectId}`} projectId={projectId} userId={session.user.id}
                  accountControls={accountControls} onSessionExpired={clearSession} /></Drafts.Provider>
              : <Workspace onSessionExpired={clearSession} onMembers={id => setSettings({ page: 'project', projectId: id })} />}
          </>
        )}
      </main>
    </>
  )
}
