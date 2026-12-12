import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { CanvasAction } from './canvas-action'
import { animateDocument, phoneEditorQuery } from './document-motion'
import { DocumentOutline, narrowOutlineQuery } from './document-outline'
import { DocumentTitle } from './document-title'

const DocumentContent = lazy(() => import('./document-content'))

export type DocumentCard = { id: string; title: string }

export function CanvasDocument({ card, documentsUrl, canEdit, onSaved, onClose, onSessionExpired, onUnsavedChange, onTitleUnsavedChange }: {
  card: DocumentCard
  documentsUrl: string
  canEdit: boolean
  onSaved: (card: DocumentCard) => void
  onClose: () => void
  onSessionExpired: () => void
  onUnsavedChange: (unsaved: boolean) => void
  onTitleUnsavedChange: (unsaved: boolean) => void
}) {
  const [fullScreen, setFullScreen] = useState(false)
  const [onPhone, setOnPhone] = useState(() => window.matchMedia(phoneEditorQuery).matches)
  const [header, setHeader] = useState<HTMLDivElement | null>(null)
  const [diagramsOpen, setDiagramsOpen] = useState(false)
  const [diagramHost, setDiagramHost] = useState<HTMLElement | null>(null)
  const [sheetOpen, setSheetOpen] = useState(false)
  const expanded = onPhone || fullScreen
  const dialog = useRef<HTMLElement>(null)
  const page = useRef<HTMLDivElement>(null)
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
    if (fullScreen) setDiagramsOpen(false)
    setFullScreen(!fullScreen)
  }

  function openDiagrams() {
    setSheetOpen(false)
    if (!expanded) toggleFullScreen()
    setDiagramsOpen(true)
  }

  return (
    <section ref={dialog} className="canvas-document" role="dialog" aria-label={card.title}
      aria-modal={expanded || undefined} data-full-screen={expanded || undefined} data-diagrams-open={diagramsOpen || undefined}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return
        event.stopPropagation()
        if (diagramsOpen && event.target instanceof Node && diagramHost?.contains(event.target)) setDiagramsOpen(false)
        else if (fullScreen && !onPhone) toggleFullScreen()
        else onClose()
      }}>
      <header className="canvas-document-bar">
        <CanvasAction icon="close" label="Close document" autoFocus={!canEdit} onClick={onClose} />
        {expanded && (
          <>
            <div className="document-diagram-toggle">
              <CanvasAction icon="diagram" label={diagramsOpen ? 'Hide diagrams' : 'Diagrams'}
                aria-expanded={diagramsOpen} onClick={() => diagramsOpen ? setDiagramsOpen(false) : openDiagrams()} />
            </div>
            <div className="document-view-tabs" role="group" aria-label="Document view">
              <button type="button" aria-pressed={!diagramsOpen} onClick={() => setDiagramsOpen(false)}>Document</button>
              <button type="button" aria-pressed={diagramsOpen} onClick={openDiagrams}>Diagrams</button>
            </div>
          </>
        )}
        {expanded && !diagramsOpen && <button className="document-outline-trigger" type="button" aria-haspopup="dialog"
          aria-expanded={sheetOpen} onClick={() => setSheetOpen(true)}>Contents</button>}
        {!onPhone && <CanvasAction icon={fullScreen ? 'exit-full-screen' : 'full-screen'}
          label={fullScreen ? 'Exit full screen' : 'Full screen'} onClick={toggleFullScreen} />}
        {canEdit ? (
          <DocumentTitle card={card} url={`${documentsUrl}/${card.id}`} onSaved={onSaved}
            onSessionExpired={onSessionExpired} onUnsavedChange={onTitleUnsavedChange} />
        ) : <h2 className="canvas-document-title" title={card.title}>{card.title}</h2>}
        <div className="canvas-document-status" ref={setHeader} />
      </header>
      <div className="canvas-document-body">
        <div ref={page} className="canvas-document-page">
          <Suspense fallback={<p role="status">Loading editor…</p>}>
            <DocumentContent url={`${documentsUrl}/${card.id}/collaboration`} title={card.title} canEdit={canEdit} header={header}
              diagramHost={diagramHost} diagramsOpen={diagramsOpen} openDiagrams={openDiagrams} showPassage={() => { if (onPhone) setDiagramsOpen(false) }}
              onSessionExpired={onSessionExpired} onUnsavedChange={onUnsavedChange} />
          </Suspense>
        </div>
        <aside className="document-diagram-pane" aria-label="Diagrams" ref={setDiagramHost} hidden={!diagramsOpen} />
        {expanded && !diagramsOpen && <DocumentOutline page={page} sheetOpen={sheetOpen} onSheetClose={() => setSheetOpen(false)} />}
      </div>
    </section>
  )
}
