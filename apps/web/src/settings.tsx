import './settings.css'
import { useState } from 'react'
import { AccountPage } from './account'
import { DeveloperPage } from './ai-access'
import { WorkspaceDialog } from './workspace-dialog'

const pages = { account: 'Account', developer: 'Developer' } as const
export type SettingsPage = keyof typeof pages

export function Settings({ page, onPage, userId, onRenamed, onPasswordChange, onClose, onSessionExpired }: {
  page: SettingsPage
  onPage: (page: SettingsPage) => void
  userId: string
  onRenamed: (name: string) => void
  onPasswordChange: (change: Promise<Response | void>) => void
  onClose: () => void
  onSessionExpired: () => void
}) {
  const [busy, setBusy] = useState(false)
  // A new token is shown once, so the window stays open until it is dismissed.
  const [secret, setSecret] = useState('')
  const locked = busy || !!secret
  return <div onKeyDown={event => event.stopPropagation()}>
    <WorkspaceDialog title="Settings" className="settings" busy={locked} onClose={onClose}>
      <div className="settings-layout">
        <nav aria-label="Settings">
          {(Object.keys(pages) as SettingsPage[]).map(id => <button key={id} type="button" disabled={locked && id !== page}
            aria-current={id === page ? 'page' : undefined} onClick={() => onPage(id)}>{pages[id]}</button>)}
        </nav>
        <section className="settings-page" aria-label={pages[page]} key={page}>
          {page === 'account'
            ? <AccountPage userId={userId} onRenamed={onRenamed} onPasswordChange={onPasswordChange} onBusy={setBusy} onSessionExpired={onSessionExpired} />
            : <DeveloperPage userId={userId} busy={busy} setBusy={setBusy} secret={secret} setSecret={setSecret} onSessionExpired={onSessionExpired} />}
        </section>
      </div>
    </WorkspaceDialog>
  </div>
}
