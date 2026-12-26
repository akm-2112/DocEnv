import { ActiveDraft, DraftCapture, Drafts } from './document-draft'
import { useContext, useCallback, type CSSProperties, lazy, Suspense, type ReactNode, type RefObject, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ReviewLink } from './project-visual-links'
import { CanvasAction } from './canvas-action'
import { animateDocument, phoneEditorQuery } from './document-motion'
import { DocumentOutline, narrowOutlineQuery, type PaneTab } from './document-outline'
import { DocumentPaneDivider, useDocumentPaneWidth } from './document-pane-divider'
import { DocumentTitle } from './document-title'
import type { Doc } from 'yjs'

const RevisionHistory = lazy(() => import('./revision-history'))

const diagramTabsQuery = '(max-width: 700px)'
const DocumentContent = lazy(() => import('./document-content'))

type Repository = { path: string; state: 'synced' | 'paused' | 'missing'; pending: boolean }
export type DocumentCard = { id: string; title: string; repository?: Repository | null }

export function repositoryLabel(source: Repository) {
  if (source.state === 'paused') return 'Sync paused'
  if (source.state === 'missing') return 'Source missing'
  return source.pending ? 'Pending Git sync' : 'Git synced'
}

// Kept while switching between documents, so full screen and the side panel stay put.
export type EditorView = { fullScreen: boolean; tab: PaneTab }

type DocumentProps = {
  view: RefObject<EditorView>
  explorer: ReactNode
  userId: string
  card: DocumentCard
  documentsUrl: string
  canEdit: boolean
  canEditVisuals: boolean
  // Another person moved the open document to Trash, or restored it since.
  removed: 'trashed' | 'restored' | null
  onRestore?: () => void
  onReopen: () => void
  onSaved: (card: DocumentCard) => void
  onClose: () => void
  onSessionExpired: () => void
  onUnsavedChange: (unsaved: boolean) => void
  onTitleUnsavedChange: (unsaved: boolean) => void
}

export function CanvasDocument(props: DocumentProps) {
  const drafts = useContext(Drafts)!
  const { userId, documentsUrl, card, canEditVisuals } = props
  const [scope] = useState(() => ({ userId, url: documentsUrl + '/' + card.id, visualsOnly: Boolean(card.repository) }))
  const [capture, setCapture] = useState(() => new DraftCapture(scope))
  const recovery = drafts.find(scope, canEditVisuals)
  useLayoutEffect(() => {
    if (recovery) return
    drafts.active = capture
    return () => { if (drafts.active === capture) drafts.active = undefined }
  }, [drafts, capture, recovery])

  if (recovery) {
    function choose(resume: boolean) {
      if (!resume && !window.confirm('Discard the unsaved draft from this tab?')) return
      drafts.clear()
      setCapture(new DraftCapture(scope, resume ? recovery : undefined))
    }
    return (
      <section className="canvas-document" role="dialog" aria-labelledby="recover-heading">
        <div className="state">
          <h2 id="recover-heading">Recover unsaved changes?</h2>
          <p>Your session ended while editing {card.title}. Recovering resumes autosave if the document hasn’t been restored.</p>
          <button type="button" autoFocus className="primary-action" onClick={() => choose(true)}>Recover draft</button>{' '}
          <button type="button" onClick={() => choose(false)}>Discard draft</button>
        </div>
      </section>
    )
  }
  return <ActiveDraft.Provider value={capture}><OpenDocument {...props} /></ActiveDraft.Provider>
}

function OpenDocument({ removed, onRestore, onReopen, view, explorer, card, documentsUrl, canEdit, canEditVisuals, onSaved, onClose, onSessionExpired, onUnsavedChange, onTitleUnsavedChange }: DocumentProps) {
  const capture = useContext(ActiveDraft)!
  const [linkMessage, setLinkMessage] = useState('')
  useEffect(() => {
    if (!linkMessage) return
    const timer = window.setTimeout(() => setLinkMessage(''), 3000)
    return () => window.clearTimeout(timer)
  }, [linkMessage])

  async function copyDocumentLink() {
    const url = new URL(window.location.pathname, window.location.origin)
    url.searchParams.set('document', card.id)
    try {
      await navigator.clipboard.writeText(url.href)
      setLinkMessage('Link copied')
    } catch {
      setLinkMessage('Copy the link from the address bar.')
    }
  }

  const [generation, setGeneration] = useState('')
  const [session, setSession] = useState(0)
  const [others, setOthers] = useState(false)
  const [notice, setNotice] = useState<'restored' | 'draft' | null>(null)
  const [live, setLive] = useState<Doc | null>(null)
  const [position, setPosition] = useState<number | null>(null)
  const [dirty, setDirty] = useState(false)
  const [titleDirty, setTitleDirty] = useState(false)
  const trackContent = useCallback((value: boolean) => { setDirty(value); onUnsavedChange(value) }, [onUnsavedChange])
  const trackTitle = useCallback((value: boolean) => { setTitleDirty(value); onTitleUnsavedChange(value) }, [onTitleUnsavedChange])
  const historyTrigger = useRef<HTMLButtonElement>(null)
  const history = position !== null && live !== null
  const reviewing = Boolean(useContext(ReviewLink))
  const [fullScreen, setFullScreen] = useState(reviewing || view.current.fullScreen)
  const [tab, setTab] = useState(view.current.tab)
  useEffect(() => { view.current = { fullScreen, tab } }, [view, fullScreen, tab])
  const [onPhone, setOnPhone] = useState(() => window.matchMedia(phoneEditorQuery).matches)
  const [recoveryHost, setRecoveryHost] = useState<HTMLDivElement | null>(null)
  const [header, setHeader] = useState<HTMLDivElement | null>(null)
  const [diagramsOpen, setDiagramsOpen] = useState(reviewing || Boolean(capture.recovery?.drawing || capture.recovery?.mermaid))
  const [diagramHost, setDiagramHost] = useState<HTMLElement | null>(null)
  const [sheetOpen, setSheetOpen] = useState(false)
  const [outlineOpen, setOutlineOpen] = useState(true)
  const [outlineWidth, setOutlineWidth] = useDocumentPaneWidth('outline')
  const [diagramWidth, setDiagramWidth] = useDocumentPaneWidth('diagrams')
  const diagramsChosen = useRef(reviewing)
  const expanded = onPhone || fullScreen
  const dialog = useRef<HTMLElement>(null)
  const page = useRef<HTMLDivElement>(null)
  const diagramToggle = useRef<HTMLButtonElement>(null)
  const diagramTab = useRef<HTMLButtonElement>(null)
  const resizeFrom = useRef<{ rect: DOMRect; block?: Element; offset: number } | null>(null)

  useEffect(() => {
    const query = window.matchMedia(phoneEditorQuery)
    const outlineQuery = window.matchMedia(narrowOutlineQuery)
    const update = () => setOnPhone(query.matches)
    const closeWideSheet = () => { if (!outlineQuery.matches) setSheetOpen(false) }
    query.addEventListener('change', update)
    outlineQuery.addEventListener('change', closeWideSheet)
    return () => {
      query.removeEventListener('change', update)
      outlineQuery.removeEventListener('change', closeWideSheet)
    }
  }, [])

  useLayoutEffect(() => {
    const previous = resizeFrom.current
    const element = dialog.current
    const scroller = page.current
    if (!previous || !element || !scroller) return
    resizeFrom.current = null

    animateDocument(element, 'resize', previous.rect)
    if (previous.block?.isConnected) {
      const rect = scroller.getBoundingClientRect()
      const scale = rect.height / scroller.offsetHeight || 1
      const block = previous.block.getBoundingClientRect()
      scroller.scrollTop += (block.top + block.height * previous.offset - rect.top) / scale
    } else {
      scroller.scrollTop = previous.offset
    }
  }, [expanded])

  function toggleFullScreen() {
    const element = dialog.current
    const scroller = page.current
    if (!element || !scroller || onPhone) return
    const top = scroller.getBoundingClientRect().top
    const block = scroller.scrollTop > 0
      ? Array.from(scroller.querySelectorAll('.rich-document > *')).find((node) => node.getBoundingClientRect().bottom > top)
      : undefined
    const rect = block?.getBoundingClientRect()
    const offset = rect ? (top - rect.top) / Math.max(1, rect.height) : scroller.scrollTop
    resizeFrom.current = { rect: element.getBoundingClientRect(), block, offset }
    setSheetOpen(false)

    setFullScreen(!fullScreen)
  }

  function reopenRestored() {
    capture.recovery = undefined
    setPosition(null)
    setGeneration('')
    setLive(null)
    setNotice('restored')
    setSession(value => value + 1)
  }

  // Keep the sync subscription stable while local drafts and save status change.
  const pendingDraft = useRef(false)
  useLayoutEffect(() => { pendingDraft.current = dirty || titleDirty }, [dirty, titleDirty])
  const handleRestore = useCallback((pending: boolean) => {
    if (pending || pendingDraft.current) {
      setPosition(null)
      setNotice('draft')
    } else reopenRestored()
  }, [])

  const historyReady = live !== null && !dirty && !titleDirty && notice !== 'draft' && !removed
  function openHistory() {
    setPosition(page.current?.scrollTop ?? 0)
  }

  function closeHistory() {
    setPosition(null)
    requestAnimationFrame(() => historyTrigger.current?.focus({ preventScroll: true }))
  }

  function closeDiagrams() {
    diagramsChosen.current = true
    setDiagramsOpen(false)
  }

  const openLinkedDiagrams = useCallback(() => {
    if (diagramsChosen.current || window.matchMedia(diagramTabsQuery).matches) return false
    diagramsChosen.current = true
    setDiagramsOpen(true)
    return true
  }, [])

  function openDiagrams() {
    diagramsChosen.current = true
    setSheetOpen(false)
    if (!expanded) toggleFullScreen()
    setDiagramsOpen(true)
  }

  return (
    <section ref={dialog} className="canvas-document" role="dialog" aria-label={card.title}
      aria-modal={expanded || history || undefined} data-full-screen={expanded || history || undefined} data-history={history || undefined} data-diagrams-open={!history && diagramsOpen || undefined}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return
        event.stopPropagation()
        if (history) closeHistory()
        else if (diagramsOpen && event.target instanceof Node && diagramHost?.contains(event.target)) {
          closeDiagrams()
          const trigger = window.matchMedia(diagramTabsQuery).matches ? diagramTab : diagramToggle
          trigger.current?.focus({ preventScroll: true })
        } else if (fullScreen && !onPhone) toggleFullScreen()
        else onClose()
      }}>
      <header className="canvas-document-bar">
        <CanvasAction icon="close" label="Close document" autoFocus={!canEdit} onClick={onClose} />
        <div className="document-view-tabs" role="group" aria-label="Document view">
          <button type="button" aria-pressed={!diagramsOpen} onClick={closeDiagrams}>Document</button>
          <button ref={diagramTab} type="button" aria-pressed={diagramsOpen} onClick={openDiagrams}>Diagrams</button>
        </div>
        {expanded && <button className="document-outline-trigger" type="button" aria-haspopup="dialog"
          aria-expanded={sheetOpen} onClick={() => { if (window.matchMedia(diagramTabsQuery).matches) closeDiagrams(); setSheetOpen(true) }}>Contents</button>}
        {!onPhone && <CanvasAction icon={fullScreen ? 'exit-full-screen' : 'full-screen'}
          label={fullScreen ? 'Exit full screen' : 'Full screen'} onClick={toggleFullScreen} />}
        {canEdit ? (
          <DocumentTitle key={session} generation={generation} paused={notice === 'draft' || !!removed} card={card} url={`${documentsUrl}/${card.id}`} onSaved={onSaved}
            onSessionExpired={onSessionExpired} onUnsavedChange={trackTitle} />
        ) : <h2 className="canvas-document-title" title={card.title}>{card.title}</h2>}
        {card.repository && <small className="repository-label" title={card.repository.path}>
          {repositoryLabel(card.repository)} · Text read only
        </small>}
        <div className="canvas-document-status" ref={setHeader} />
        <CanvasAction ref={historyTrigger} icon="history" label="Revision history" disabled={!historyReady} onClick={openHistory} />
        <div className="document-share">
          <CanvasAction icon="copy" label="Copy document link" onClick={copyDocumentLink} />
          {linkMessage && <span role="status">{linkMessage}</span>}
        </div>
      </header>
      <div ref={setRecoveryHost} />
      {removed && <div className="restore-notice" role="alert">
        <span>{removed === 'trashed' ? 'This document was moved to Trash.' : 'This document is back.'}
          {(dirty || titleDirty) && ' Your latest edits are only in this tab. Copy them before leaving.'}</span>
        {removed === 'trashed' ? onRestore && <button type="button" onClick={onRestore}>Restore</button>
          : <button type="button" onClick={() => {
            if (window.confirm('Discard your local edits and open the saved document?')) onReopen()
          }}>Open saved document</button>}
      </div>}
      {notice && !removed && !history && <div className="restore-notice" role={notice === 'draft' ? 'alert' : 'status'}>
        {notice === 'draft' ? <>
          <span>Another session restored this document. Sync paused. Your edits are only in this tab. Copy or export them before leaving.</span>
          <button onClick={() => {
            if (window.confirm('Discard your local draft and open the restored version?')) reopenRestored()
          }}>Open restored version</button>
        </> : <>
          <span>{card.repository ? 'Synced document updated' : 'Revision restored successfully'}</span>
          <button disabled={!live || dirty || titleDirty} onClick={() => { setNotice(null); setPosition(0) }}>View history</button>
          <CanvasAction icon="close" label="Dismiss restore notice" onClick={() => setNotice(null)} />
        </>}
      </div>}
      <div className="canvas-document-body"
        style={{ '--outline-width': `${outlineWidth}%`, '--diagram-width': `${diagramWidth}%` } as CSSProperties}>
        {expanded && <div className="document-outline-toggle">
          <CanvasAction icon="outline" label={outlineOpen ? 'Hide outline' : 'Show outline'}
            aria-expanded={outlineOpen} onClick={() => setOutlineOpen(open => !open)} />
        </div>}
        {expanded && <DocumentOutline page={page} sidebarOpen={outlineOpen} sheetOpen={sheetOpen}
          onSheetClose={() => setSheetOpen(false)} tab={tab} onTab={setTab} explorer={explorer}
          onHistory={historyReady ? openHistory : undefined} />}
        {expanded && outlineOpen && <DocumentPaneDivider pane="outline" width={outlineWidth} onResize={setOutlineWidth} />}
        <div ref={page} className="canvas-document-page">
          <Suspense fallback={<p role="status">Loading editor…</p>}>
            <DocumentContent recoveryHost={recoveryHost} key={session} onRestore={handleRestore} onGeneration={setGeneration} onOthers={setOthers}
              onLive={setLive} url={`${documentsUrl}/${card.id}/collaboration`} title={card.title} canEdit={canEdit} canEditVisuals={canEditVisuals} header={header}
              diagramHost={diagramHost} diagramsOpen={diagramsOpen} openDiagrams={openDiagrams} openLinkedDiagrams={openLinkedDiagrams}
              showPassage={() => { if (window.matchMedia(diagramTabsQuery).matches) closeDiagrams() }}
              onSessionExpired={onSessionExpired} onUnsavedChange={trackContent} />
          </Suspense>
        </div>
        {diagramsOpen && <DocumentPaneDivider pane="diagrams" width={diagramWidth} onResize={setDiagramWidth} />}
        <div className="document-diagram-toggle">
          <CanvasAction ref={diagramToggle} icon="diagram" label={diagramsOpen ? 'Hide diagrams' : 'Diagrams'}
            aria-expanded={diagramsOpen} onClick={() => diagramsOpen ? closeDiagrams() : openDiagrams()} />
        </div>
        <aside className="document-diagram-pane" aria-label="Diagrams" ref={setDiagramHost} hidden={!diagramsOpen} />
      </div>
      {history && <Suspense fallback={<p role="status">Opening history…</p>}>
        <RevisionHistory others={others} onRestored={reopenRestored} live={live} title={card.title} position={position} canEdit={canEditVisuals} visualsOnly={Boolean(card.repository)}
          url={`${documentsUrl}/${card.id}/revisions`} onSessionExpired={onSessionExpired} onBack={closeHistory} />
      </Suspense>}
    </section>
  )
}
