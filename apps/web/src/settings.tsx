import './settings.css'
import { useEffect, useRef, useState } from 'react'
import { AccountPage } from './account'
import { DeveloperPage } from './ai-access'
import { ProjectMembers, WorkspaceMembers } from './members'
import { WorkspaceDialog } from './workspace-dialog'

const pages = { account: 'Account', developer: 'Developer', workspace: 'Workspace members', project: 'Project members' } as const
type Page = keyof typeof pages
export type SettingsView = { page: Page; projectId?: string; invite?: boolean }

export function Settings({ view: { page, projectId, invite }, onView, userId, onRenamed, onPasswordChange, onClose, onSessionExpired }: {
  view: SettingsView
  onView: (view: SettingsView) => void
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
  const shared = { userId, busy, setBusy, onSessionExpired }
  const tabs = useRef<HTMLElement>(null)
  // On a phone the tabs scroll sideways.
  useEffect(() => { tabs.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }) }, [page])
  return <div onKeyDown={event => event.stopPropagation()}>
    <WorkspaceDialog title="Settings" className="settings" busy={locked} onClose={onClose}>
      <div className="settings-layout">
        <nav aria-label="Settings" ref={tabs}>
          {(Object.keys(pages) as Page[]).map(id => <button key={id} type="button" disabled={locked && id !== page}
            aria-current={id === page ? 'page' : undefined} onClick={() => onView({ page: id, projectId })}>{pages[id]}</button>)}
        </nav>
        <section className="settings-page" aria-label={pages[page]} key={page}>
          {page === 'account' && <AccountPage userId={userId} onRenamed={onRenamed} onPasswordChange={onPasswordChange} onBusy={setBusy} onSessionExpired={onSessionExpired} />}
          {page === 'developer' && <DeveloperPage {...shared} secret={secret} setSecret={setSecret} />}
          {page === 'workspace' && <WorkspaceMembers {...shared} onInvite={() => onView({ page: 'project', projectId, invite: true })} />}
          {page === 'project' && <ProjectMembers {...shared} projectId={projectId} invite={invite} onProject={id => onView({ page, projectId: id })} />}
        </section>
      </div>
    </WorkspaceDialog>
  </div>
}
