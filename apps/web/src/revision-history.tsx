import { EditorContent, useEditor } from '@tiptap/react'
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import * as Y from 'yjs'
import { CanvasAction } from './canvas-action'
import { documentExtensions } from './document-content'
import type { Diagram } from './document-diagram-links'
import { DocumentDiagrams } from './document-diagrams'
import { DocumentPaneDivider } from './document-pane-divider'
import { RevisionComparison } from './revision-comparison'
import { RestoreDialog } from './restore-dialog'
import type { SavedVersion } from './document-sync'
import { RevisionSidebar } from './revision-sidebar'
import type { Revision } from './revision-timeline'
import './revision-history.css'

const narrow = '(max-width: 900px)'
const noop = () => false

function Preview({ compare, snapshot, title, host, diagrams, toggle, position }: {
  compare: { title: string; bytes: Uint8Array } | null
  snapshot: Y.Doc
  title: string
  host: HTMLElement | null
  diagrams: boolean
  toggle: (open: boolean) => void
  position: number
}) {
  const editor = useEditor({
    extensions: documentExtensions(snapshot, true),
    editable: false,
    editorProps: { attributes: { class: 'rich-document', role: 'article', 'aria-label': 'Revision preview' } },
  })
  useLayoutEffect(() => {
    const page = editor?.view.dom.closest('.canvas-document-page')
    if (page) page.scrollTop = position
  }, [editor, position])
  if (compare && editor) return <RevisionComparison snapshot={snapshot} schema={editor.schema}
    current={compare} title={title} openDiagrams={() => toggle(true)} host={diagrams ? host : null} />
  return <>
    {editor && <DocumentDiagrams preview editor={editor} document={snapshot} title={title} editable={false}
      host={host} paneOpen={diagrams} openPane={() => toggle(true)} openLinkedDiagrams={noop}
      showPassage={() => { if (matchMedia(narrow).matches) toggle(false) }} onDrawingDirtyChange={noop} />}
    <EditorContent editor={editor} className="document-content" />
  </>
}

async function readCurrent(url: string, onSessionExpired: () => void, signal?: AbortSignal) {
  const response = await fetch(url.replace(/\/revisions$/, '/collaboration'), { signal, cache: 'no-store' })
  if (response.status === 401) onSessionExpired()
  if (!response.ok) throw new Error('Unable to read current version')
  const data: SavedVersion = await response.json()
  return { title: data.title, liveVersion: data.liveVersion, bytes: Uint8Array.from(atob(data.state), c => c.charCodeAt(0)) }
}

export default function RevisionHistory({ others, onRestored, live, title, position, url, canEdit, visualsOnly, onBack, onSessionExpired }: {
  others: boolean
  onRestored: () => void
  live: Y.Doc
  title: string
  position: number
  url: string
  canEdit: boolean
  visualsOnly: boolean
  onBack: () => void
  onSessionExpired: () => void
}) {
  const [selected, setSelected] = useState<Revision | null>(null)
  const [current, setCurrent] = useState<Awaited<ReturnType<typeof readCurrent>> | null>(null)
  const [refresh, setRefresh] = useState(0)
  const [confirming, setConfirming] = useState(false)
  const [comparing, setComparing] = useState(false)
  const [changed, setChanged] = useState(false)
  const [snapshot, setSnapshot] = useState<Y.Doc | null>(null)
  const [failed, setFailed] = useState(false)
  const [sheet, setSheet] = useState(() => matchMedia(narrow).matches)
  const [host, setHost] = useState<HTMLElement | null>(null)
  const [diagrams, setDiagrams] = useState(false)
  const [width, setWidth] = useState(22)
  const [visualWidth, setVisualWidth] = useState(32)
  const back = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    const mark = () => setChanged(true)
    live.on('update', mark)
    return () => live.off('update', mark)
  }, [live])

  // Pair the preview with the exact version read under the server lock.
  useEffect(() => {
    const request = new AbortController()
    readCurrent(url, onSessionExpired, request.signal).then(version => {
      if (!request.signal.aborted) setCurrent(version)
    }).catch(() => { if (!request.signal.aborted) setFailed(true) })
    return () => request.abort()
  }, [url, refresh, onSessionExpired])

  function choose(entry: Revision | null) {
    setSheet(false)
    back.current?.focus()
    setComparing(false)
    setSnapshot(null)
    setFailed(false)
    setSelected(entry ? { ...entry } : null)
    if (!entry) {
      setChanged(false)
      setCurrent(null)
      setRefresh(value => value + 1)
    }
  }

  const baseline = selected ? null : current
  useEffect(() => {
    if (!baseline && !selected) return
    const request = new AbortController()
    // No presence or sync provider is attached to this isolated document.
    const doc = new Y.Doc()
    async function load() {
      let bytes = baseline?.bytes
      if (selected) {
        const response = await fetch(url + '/' + selected.id, { signal: request.signal })
        if (response.status === 401) return onSessionExpired()
        if (!response.ok) throw new Error()
        const revision = await response.json()
        if (revision.formatVersion !== 1) throw new Error()
        bytes = Uint8Array.from(atob(revision.snapshot), char => char.charCodeAt(0))
      }
      if (request.signal.aborted || !bytes) return
      Y.applyUpdate(doc, bytes)
      setDiagrams(doc.getMap('diagrams').size > 0 && !matchMedia(narrow).matches)
      setSnapshot(doc)
    }
    load().catch(() => { if (!request.signal.aborted) setFailed(true) })
    return () => { request.abort(); doc.destroy() }
  }, [url, baseline, selected, onSessionExpired])

  const heading = selected?.title ?? current?.title ?? title
  const stale = changed || Boolean(current && current.title !== title)
  return <div className="revision-history" data-sheet={sheet || undefined} data-visuals={diagrams || undefined}
    onKeyDown={event => {
      if (event.key === 'Escape' && sheet && matchMedia(narrow).matches) {
        event.stopPropagation()
        setSheet(false)
        back.current?.focus()
      }
    }}>
    <header className="canvas-document-bar">
      <CanvasAction icon="back" ref={back} autoFocus label="Back to document" onClick={onBack} />
      <h2 className="canvas-document-title">{heading}</h2>
      {stale && <button onClick={() => choose(null)}>View latest</button>}
      <span className="revision-mobile"><CanvasAction icon="history" label="Show timeline" onClick={() => setSheet(true)} /></span>
      <CanvasAction icon="diagram" label={diagrams ? 'Hide diagrams' : 'Diagrams'} aria-expanded={diagrams} onClick={() => setDiagrams(!diagrams)} />
    </header>
    <div className="canvas-document-body" style={{ '--outline-width': width + '%', '--diagram-width': visualWidth + '%' } as CSSProperties}>
      {sheet && <button className="revision-shade" aria-label="Dismiss timeline" onClick={() => setSheet(false)} />}
      <RevisionSidebar url={url} canEdit={canEdit} selected={selected} choose={choose}
        onSessionExpired={onSessionExpired} closeSheet={() => { setSheet(false); back.current?.focus() }} />
      <DocumentPaneDivider pane="outline" width={width} onResize={setWidth} />
      <div className="canvas-document-page">
        <div className="revision-stamp">
          <span>{selected ? [selected.name, new Date(selected.createdAt).toLocaleString()].filter(Boolean).join(' · ') : 'Current version · Read only'}</span>
          {selected && snapshot && current && <button type="button" aria-pressed={comparing} onClick={() => setComparing(!comparing)}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
              <path d="M3 7h18m-4-4 4 4-4 4M21 17H3m4-4-4 4 4 4" />
            </svg>
            Compare
          </button>}
          {canEdit && selected && snapshot && current && <button type="button" onClick={() => setConfirming(true)}>{visualsOnly ? 'Restore visuals' : 'Restore'}</button>}
        </div>
        {confirming && current && selected && snapshot && canEdit && <RestoreDialog
          visualCount={visualsOnly ? [...snapshot.getMap<Diagram>('diagrams').values()]
            .filter(diagram => !('source' in diagram)).length : undefined}
          revision={selected} url={url} expected={current.liveVersion}
          others={others} stale={stale} onClose={() => setConfirming(false)} onRestored={onRestored} onSessionExpired={onSessionExpired}
          onReview={async () => {
            const latest = await readCurrent(url, onSessionExpired)
            setCurrent(latest)
            setChanged(false)
            setComparing(true)
            setConfirming(false)
          }} />}
        {failed ? <p role="alert">Couldn’t load this version. <button onClick={() => choose(current ? selected : null)}>Retry</button></p>
          : snapshot ? <Preview compare={comparing ? current : null} key={snapshot.guid} snapshot={snapshot} title={heading} position={selected ? 0 : position}
            host={host} diagrams={diagrams} toggle={setDiagrams} /> : <p role="status">Loading preview…</p>}
      </div>
      {diagrams && <DocumentPaneDivider pane="diagrams" width={visualWidth} onResize={setVisualWidth} />}
      <aside className="document-diagram-pane" aria-label="Diagrams" hidden={!diagrams} ref={setHost} />
    </div>
  </div>
}
