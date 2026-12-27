import { drawingPayload, type Drawing } from './canvas-drawings'
import { connectionPayload, type Connection } from './canvas-arrows'
import { Drafts } from './document-draft'
import { useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { ProjectVisualLinks, ReviewLink } from './project-visual-links'
import { DocumentExplorer, ExplorerPanel, useExplorer } from './document-explorer'
import { Logo } from './logo'
import { ProjectTrash } from './project-trash'
import { ProjectMenu } from './project-menu'
import { DocumentSearch } from './document-search'
import { CanvasDocument, type DocumentCard, type EditorView } from './canvas-document'
import type { CanvasCard } from './canvas-layout'
import { CanvasHistory, layoutPayload, type Change, type HistoryDirection, type Receipt } from './canvas-history'
import { CanvasViewport, type CanvasViewportHandle } from './canvas-viewport'

type Project = { name: string; role: 'view' | 'edit'; documents: CanvasCard[]; drawings: Drawing[]; connections: Connection[] }
type CanvasState =
  | { status: 'loading' | 'unavailable' | 'error' }
  | ({ status: 'ready' } & Project)

export function ProjectCanvas({ projectId, userId, accountControls, onSessionExpired }: {
  projectId: string
  userId: string
  accountControls: ReactNode
  onSessionExpired: () => void
}) {
  const drafts = useContext(Drafts)!
  const [canvas, setCanvas] = useState<CanvasState>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const [openDocumentId, setOpenDocumentId] = useState<string | null>(null)
  const [reviewOpen, setReviewOpen] = useState(false)
  const [reviewLink, setReviewLink] = useState<string | null>(null)
  const [visualVersion, setVisualVersion] = useState(0)
  const [missingDocument, setMissingDocument] = useState(false)
  const [revealId, setRevealId] = useState<string | null>(null)
  const viewport = useRef<CanvasViewportHandle>(null)
  const editorView = useRef<EditorView>({ fullScreen: false, tab: 'outline' })
  const locateNext = useRef<string | null>(null)
  const explorer = useExplorer(`docenv.explorer:${userId}/${projectId}`)
  const [hintedId, setHintedId] = useState<string | null>(null)
  const [hoveredCard, setHoveredCard] = useState<string | null>(null)
  const [closingDocument, setClosingDocument] = useState(false)
  const [unsavedBody, setUnsavedBody] = useState(false)
  const [unsavedTitle, setUnsavedTitle] = useState(false)
  const unsaved = unsavedBody || unsavedTitle
  function openCard(id: string) {
    const url = new URL(window.location.href)
    url.searchParams.set('document', id)
    window.history.replaceState(window.history.state, '', url)
    setMissingDocument(false)
    setOpenDocumentId(id)
  }

  const closeDocument = useCallback(() => {
    if (closingDocument) return
    if (unsaved && !window.confirm('Leave this document with unsaved changes?')) return
    setClosingDocument(true)
  }, [closingDocument, unsaved])

  const finishClosingDocument = useCallback(() => {
    const url = new URL(window.location.href)
    url.searchParams.delete('document')
    window.history.replaceState(window.history.state, '', url)
    setOpenDocumentId(null)
    editorView.current = { fullScreen: false, tab: 'outline' }
    const target = locateNext.current
    locateNext.current = null
    if (target) requestAnimationFrame(() => viewport.current?.locate(target))
    if (reviewLink) {
      setReviewLink(null)
      setReviewOpen(true)
    }
    setRevealId(null)
    setClosingDocument(false)
  }, [reviewLink])

  useEffect(() => {
    if (!unsaved) return
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault() }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [unsaved])
  const [creating, setCreating] = useState(false)
  const [createError, setCreateError] = useState('')
  const [layoutBusy, setLayoutBusy] = useState(false)
  const [layoutError, setLayoutError] = useState('')
  const [offline, setOffline] = useState(false)
  // A change that did not reach the server. Its versions protect newer work on retry.
  const [failed, setFailed] = useState<{ change: Change; direction?: HistoryDirection } | null>(null)
  const refreshCanvas = useRef<() => void | Promise<void>>(() => {})
  const projectUrl = `/api/projects/${encodeURIComponent(projectId)}`
  const documentsUrl = `${projectUrl}/documents`
  const listed = canvas.status === 'ready' && canvas.documents.find((card) => card.id === openDocumentId)
  // Keep the editor open when someone else deletes its document, so unsaved
  // text stays visible. Reload it once the document is back.
  const lastOpen = useRef<CanvasCard | null>(null)
  const [removed, setRemoved] = useState<'trashed' | 'restored' | null>(null)
  const [reopened, setReopened] = useState(0)
  if (listed) lastOpen.current = listed
  const openDocument = listed || (canvas.status === 'ready' && lastOpen.current?.id === openDocumentId && lastOpen.current)
  const openRemoved = !!openDocument && !listed
  useEffect(() => {
    if (openRemoved) return setRemoved('trashed')
    if (!removed || !openDocumentId) return setRemoved(null)
    if (removed === 'restored') return
    if (unsaved) return setRemoved('restored')
    setRemoved(null)
    setReopened(value => value + 1)
  }, [openRemoved, openDocumentId])
  const [trashOpen, setTrashOpen] = useState(false)
  const [justTrashed, setJustTrashed] = useState<string[]>([])
  useEffect(() => {
    if (!justTrashed.length) return
    const timer = window.setTimeout(() => setJustTrashed([]), 10_000)
    return () => window.clearTimeout(timer)
  }, [justTrashed])

  useEffect(() => {
    let editing = false
    let request: AbortController | undefined
    let stream: EventSource | undefined
    let retryStream: number | undefined
    let retryLoad: number | undefined

    function closeStream() {
      window.clearTimeout(retryStream)
      stream?.close()
      stream = undefined
    }

    function connectStream() {
      const updates = new EventSource(`${projectUrl}/events`)
      stream = updates
      const visualChange = () => setVisualVersion(value => value + 1)
      updates.onopen = () => {
        refresh()
        visualChange()
      }
      updates.addEventListener('visuals', visualChange)
      updates.addEventListener('canvas', refresh)
      updates.onerror = () => {
        refresh()
        if (updates.readyState === EventSource.CLOSED) {
          retryStream = window.setTimeout(connectStream, 3_000)
        }
      }
    }

    async function loadProject(initial = false) {
      request?.abort()
      window.clearTimeout(retryLoad)
      const current = new AbortController()
      request = current
      let late = false
      const deadline = window.setTimeout(() => { late = true; current.abort() }, 20_000)
      try {
        const response = await fetch(projectUrl, { signal: current.signal })
        if (current.signal.aborted) return
        if (response.status === 401) {
          closeStream()
          onSessionExpired()
          return
        }
        if (response.status === 404) {
          closeStream()
          if (editing) drafts.expire()
          editing = false
          setCanvas({ status: 'unavailable' })
          return
        }
        if (!response.ok) throw new Error('Project request failed')

        const project: Project = await response.json()
        if (current.signal.aborted) return
        // Capture before React unmounts the title and disconnects the live document.
        if (editing && project.role !== 'edit') drafts.expire()
        editing = project.role === 'edit'
        setCanvas({ ...project, status: 'ready' })
        setOffline(false)
        if (initial) {
          const requested = new URLSearchParams(window.location.search).get('document')
          if (requested !== null) {
            if (project.documents.some(card => card.id === requested)) {
              setRevealId(requested)
              setOpenDocumentId(requested)
            } else {
              setMissingDocument(true)
            }
          }
          connectStream()
        }
      } catch {
        if (current.signal.aborted && !late) return
        if (initial) return setCanvas({ status: 'error' })
        setOffline(true)
        retryLoad = window.setTimeout(() => void refresh(), 3_000)
      } finally {
        window.clearTimeout(deadline)
      }
    }

    // A newer refresh cancels this one. Wait for it, so a finished save never
    // continues with the canvas from before that save.
    let latest: Promise<void> = Promise.resolve()
    async function refresh() {
      latest = loadProject()
      let seen
      do {
        seen = latest
        await seen
      } while (seen !== latest)
    }

    refreshCanvas.current = refresh
    // The network can drop while a local server still answers, so ask the server.
    const checkNetwork = () => { if (stream) void refresh() }
    window.addEventListener('online', checkNetwork)
    window.addEventListener('offline', checkNetwork)
    void loadProject(true)
    return () => {
      refreshCanvas.current = () => {}
      window.removeEventListener('online', checkNetwork)
      window.removeEventListener('offline', checkNetwork)
      window.clearTimeout(retryLoad)
      closeStream()
      request?.abort()
    }
  }, [projectUrl, attempt, onSessionExpired, drafts])

  async function createDocument(position?: { x: number; y: number }) {
    if (creating || openDocumentId) return
    setCreating(true)
    setCreateError('')
    try {
      const view = viewport.current?.getCreationViewport()
      const placement = position ? { position } : view && { viewport: view }
      const response = await fetch(documentsUrl, {
        method: 'POST',
        ...(placement && {
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(placement),
        }),
      })
      if (response.status === 401) {
        onSessionExpired()
        return
      }
      if (response.status === 403) {
        setCreateError('Edit access is required.')
        refreshCanvas.current()
        return
      }
      if (!response.ok) throw new Error('Document creation failed')

      const card: CanvasCard = await response.json()
      refreshCanvas.current()
      setCanvas((current) => current.status === 'ready' && !current.documents.some(({ id }) => id === card.id)
        ? { ...current, documents: [...current.documents, card] }
        : current)
      setRevealId(card.id)
      openCard(card.id)
    } catch {
      setCreateError('Couldn’t create a document. Try again.')
    } finally {
      setCreating(false)
    }
  }

  const updateCard = useCallback((updated: DocumentCard) => {
    refreshCanvas.current()
    setCanvas((current) => current.status === 'ready'
      ? { ...current, documents: current.documents.map((card) => card.id === updated.id ? { ...card, ...updated } : card) }
      : current)
  }, [])

  const [history] = useState(() => new CanvasHistory())
  const saving = useRef<Promise<unknown> | null>(null)

  type SaveOptions = { ownRetry?: boolean; again?: boolean }
  // New arrows and drawings do not depend on earlier versions, so they wait for
  // the save in progress. Anything else would act on outdated items.
  async function saveLayout(change: Change, direction?: HistoryDirection, options: SaveOptions = {}) {
    const lines = change.kind === 'drawing' ? change.lines : undefined
    const adds = !direction && change.kind === 'drawing' && !change.before.length && !change.moves?.before.length && !lines?.before.length
    while (adds && saving.current) await saving.current
    if (saving.current) return false
    const save = sendLayout(change, direction, options)
    saving.current = save
    try {
      return await save
    } finally {
      saving.current = null
      setLayoutBusy(false)
    }
  }

  async function sendLayout(change: Change, direction?: HistoryDirection, { ownRetry = false, again = false }: SaveOptions = {}) {
    if (canvas.status !== 'ready' || canvas.role !== 'edit') return false
    const parts = change.kind === 'layout' ? [change.after]
      : [change.before, change.after, change.lines?.before ?? [], change.lines?.after ?? [], change.moves?.after ?? []]
    if (parts.some(part => part.length > 1000)) {
      setLayoutError('Change up to 1,000 items at a time.')
      return false
    }
    setLayoutBusy(true)
    setLayoutError('')
    setFailed(null)
    try {
      let url = projectUrl
      let body: string
      if (change.kind === 'drawing') {
        url += '/canvas/drawings'
        body = JSON.stringify({ drawings: drawingPayload(change.before, change.after),
          connections: connectionPayload(change.lines?.before ?? [], change.lines?.after ?? []),
          moves: layoutPayload(change.moves?.before ?? [], change.moves?.after ?? []) })
      } else {
        url += '/canvas/positions'
        body = JSON.stringify(layoutPayload(change.before, change.after))
      }
      const response = await fetch(url, {
        method: 'PUT', body, headers: { Prefer: 'return=representation', 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(15_000),
      })
      if (response.status === 401) {
        onSessionExpired()
        return false
      }
      if (response.status === 403) {
        setLayoutError('Edit access is required to change the canvas.')
        await refreshCanvas.current()
        return false
      }
      if (response.status === 409 || response.status === 404) {
        if (direction) history[direction].pop()
        setLayoutError(direction ? 'This item changed. The history step was skipped to protect newer work.'
          : again ? 'This item changed, or your change was already saved. Check the latest canvas.'
            : 'This item changed. Review the latest canvas before trying again.')
        await refreshCanvas.current()
        return false
      }
      if (!response.ok) throw new Error('Could not save canvas layout')
      history.commit(change, await response.json() as Receipt, direction)
      await refreshCanvas.current()
      return true
    } catch {
      setLayoutError('Couldn’t save the canvas change.')
      if (!ownRetry) setFailed({ change, direction })
      // Show what was saved, and find out whether the server still answers.
      void refreshCanvas.current()
      return false
    }
  }

  async function changeTrash(documents: string[], action: '' | '/restore' = '') {
    while (saving.current) await saving.current
    setLayoutError('')
    setJustTrashed([])
    try {
      const response = await fetch(`${projectUrl}/trash${action}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ documents }), signal: AbortSignal.timeout(15_000),
      })
      if (response.status === 401) {
        onSessionExpired()
        return false
      }
      if (!response.ok) setLayoutError((await response.json() as { message: string }).message + '.')
      else if (!action) setJustTrashed(documents)
      await refreshCanvas.current()
      return response.ok
    } catch {
      setLayoutError(action ? 'Couldn’t restore from Trash. Try again.' : 'Couldn’t move to Trash. Try again.')
      void refreshCanvas.current()
      return false
    }
  }

  async function replay(direction: HistoryDirection) {
    // Undo the change that is still saving, not the one before it.
    while (saving.current) await saving.current
    const action = history[direction].at(-1)
    if (action) void saveLayout(action, direction)
  }

  function browseTo(id: string) {
    setHintedId(null)
    if (explorer.phone) explorer.setOpen(false)
    if (creating || closingDocument || id === openDocumentId) return
    if (unsaved && !window.confirm('Leave this document with unsaved changes?')) return
    setUnsavedBody(false)
    setUnsavedTitle(false)
    setReviewLink(null)
    setRevealId(id)
    openCard(id)
  }

  // Return from the editor first, keeping its unsaved changes check.
  function locate(id: string) {
    setHintedId(null)
    if (explorer.phone) explorer.setOpen(false)
    if (!openDocumentId) return viewport.current?.locate(id)
    if (closingDocument || (unsaved && !window.confirm('Leave this document with unsaved changes?'))) return
    locateNext.current = id
    setClosingDocument(true)
  }

  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if (!(event.metaKey || event.ctrlKey) || event.shiftKey || event.altKey || event.key.toLowerCase() !== 'b' || event.isComposing) return
      if ((event.target as HTMLElement).closest('input, textarea, select, [contenteditable], dialog') || document.querySelector('dialog[open], [data-full-screen]')) return
      event.preventDefault()
      explorer.setOpen(!explorer.open)
    }
    window.addEventListener('keydown', shortcut)
    return () => window.removeEventListener('keydown', shortcut)
  })

  const documentList = canvas.status === 'ready' && <DocumentExplorer explorer={explorer} documents={canvas.documents}
    frames={canvas.drawings.filter(item => item.kind === 'frame')} activeId={openDocumentId} hoveredId={hoveredCard}
    onHover={setHintedId} onOpen={browseTo} onLocate={locate} />

  const createButton = canvas.status === 'ready' && canvas.role === 'edit' && (
    <button className="primary-action" type="button" disabled={creating || offline || !!openDocument} onClick={() => void createDocument()}>
      {creating ? 'Creating…' : 'Create document'}
    </button>
  )

  if ((canvas.status === 'unavailable' || (canvas.status === 'ready' && canvas.role === 'view')) &&
      drafts.pendingFor(userId, documentsUrl + '/' + openDocumentId)) {
    function checkAccess() {
      setCanvas({ status: 'loading' })
      setAttempt(current => current + 1)
    }
    return (
      <section className="state">
        <h2 role="alert">Edit access is required to recover your draft</h2>
        <p>Keep this tab open. Ask an admin to restore Edit access, then check again.</p>
        <button type="button" className="primary-action" onClick={checkAccess}>Check access</button>{' '}
        <button type="button" onClick={() => {
          if (!window.confirm('Discard the unsaved draft from this tab?')) return
          drafts.clear()
          checkAccess()
        }}>Discard draft</button>
      </section>
    )
  }

  return (
    <section className="project-canvas-page" aria-label="Project">
      <header className="project-canvas-heading">
        <div className="project-identity">
          <a className="project-home" href="/" title="Back to workspace"><Logo /></a>
          {canvas.status === 'ready' && <>
            <h1 title={canvas.name}>{canvas.name}</h1>
            <ProjectMenu projectId={projectId} canEdit={canvas.role === 'edit'}
              onReview={openDocument || creating ? undefined : () => setReviewOpen(true)}
              onTrash={openDocument || creating ? undefined : () => setTrashOpen(true)} onSessionExpired={onSessionExpired} />
          </>}
        </div>
        <div className="project-actions">
          {canvas.status === 'ready' && !openDocument && !creating && !reviewOpen && (
            <DocumentSearch documents={canvas.documents} projectUrl={projectUrl} onSessionExpired={onSessionExpired} onOpen={id => {
              if (!canvas.documents.some(card => card.id === id)) {
                window.location.assign(`/projects/${projectId}?document=${encodeURIComponent(id)}`)
                return
              }
              setRevealId(id)
              openCard(id)
            }} />
          )}
          {canvas.status === 'ready' && canvas.role === 'view' && <span className="view-access">View access</span>}
          {accountControls}
        </div>
      </header>
      {canvas.status === 'loading' && <p role="status">Opening project…</p>}
      {canvas.status === 'unavailable' && <p role="alert">This project is unavailable.</p>}
      {canvas.status === 'error' && (
        <div className="state">
          <p role="alert">Couldn’t open the project.</p>
          <button type="button" onClick={() => {
            setCanvas({ status: 'loading' })
            setAttempt((current) => current + 1)
          }}>Try again</button>
        </div>
      )}
      {canvas.status === 'ready' && (
        <>
          {reviewOpen && canvas.role === 'edit' && !openDocument && <ProjectVisualLinks
            projectUrl={projectUrl} version={visualVersion} onSessionExpired={onSessionExpired}
            onClose={() => setReviewOpen(false)} onOpen={(id, linkId) => {
              setReviewOpen(false)
              if (!canvas.documents.some(card => card.id === id)) {
                setMissingDocument(true)
                refreshCanvas.current()
                return
              }
              setReviewLink(linkId)
              setRevealId(id)
              openCard(id)
            }} />}
          {missingDocument && <p className="canvas-error" role="alert">This document is unavailable in this project.{canvas.role === 'edit' && ' Check the Trash in the project menu.'}</p>}
          {trashOpen && canvas.role === 'edit' && <ProjectTrash projectUrl={projectUrl} version={canvas} onRestore={ids => changeTrash(ids, '/restore')}
            onClose={() => setTrashOpen(false)} onSessionExpired={onSessionExpired} />}
          {(createError || layoutError) && <p className="canvas-error" role="alert">
            {createError || layoutError}
            {failed && <button type="button" disabled={offline || layoutBusy}
              onClick={() => void saveLayout(failed.change, failed.direction, { again: true })}>Try again</button>}
          </p>}
          <div className="canvas-workspace">
          {offline && !openDocument && <p className="canvas-offline" role="status">Connection lost. Reconnecting…</p>}
          {!offline && justTrashed.length > 0 && <p className="canvas-offline" role="status">
            {justTrashed.length === 1 ? 'Moved to Trash' : `Moved ${justTrashed.length} documents to Trash`}
            <button type="button" onClick={() => void changeTrash(justTrashed, '/restore')}>Restore</button>
          </p>}
          <ExplorerPanel explorer={explorer}>{documentList}</ExplorerPanel>
          <CanvasViewport ref={viewport} hintedId={openDocumentId ? null : hintedId} onHover={setHoveredCard} onCreateDocument={at => void createDocument(at)} userId={userId} viewKey={`docenv.canvas-view:${userId}/${projectId}`} documents={canvas.documents} drawings={canvas.drawings} connections={canvas.connections} canEdit={canvas.role === 'edit'}
            onTrash={ids => changeTrash(ids)} busy={layoutBusy || offline} offline={offline} onLayout={(change, ownRetry) => saveLayout(change, undefined, { ownRetry })} onHistory={replay}
            canUndo={!!history.undo.length} canRedo={!!history.redo.length} onNotice={setLayoutError}
            openId={openDocumentId} revealId={revealId} onOpen={(id) => {
              if (!creating) openCard(id)
            }} onClose={closeDocument}
            closing={closingDocument} onClosed={finishClosingDocument} emptyAction={createButton || undefined}>
            {openDocument && (
              <ReviewLink.Provider value={reviewLink}>
                <CanvasDocument view={editorView} explorer={documentList} userId={userId} key={`${openDocument.id}:${reopened}:${canvas.role}`} card={openDocument}
                  removed={removed} onReopen={() => { setRemoved(null); setReopened(value => value + 1) }}
                  onRestore={canvas.role === 'edit' ? () => void changeTrash([openDocument.id], '/restore') : undefined} documentsUrl={documentsUrl}
                  canEdit={canvas.role === 'edit' && !openDocument.repository} canEditVisuals={canvas.role === 'edit'} onSaved={updateCard} onClose={closeDocument}
                  onSessionExpired={onSessionExpired} onUnsavedChange={setUnsavedBody} onTitleUnsavedChange={setUnsavedTitle} />
              </ReviewLink.Provider>
            )}
          </CanvasViewport>
          </div>
        </>
      )}
    </section>
  )
}
