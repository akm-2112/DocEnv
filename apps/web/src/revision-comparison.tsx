import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { Schema } from '@tiptap/pm/model'
import { yXmlFragmentToProseMirrorRootNode } from '@tiptap/y-tiptap'
import * as Y from 'yjs'
import { CanvasAction } from './canvas-action'
import { VisualPreview } from './document-diagrams'
import { renderDiff } from './revision-diff'
import { compareVisuals } from './revision-visuals'

type Visual = ReturnType<typeof compareVisuals>[number]

function VisualChange({ item: { old, next, status, linksChanged } }: { item: Visual }) {
  const [previous, setPrevious] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const diagram = (previous ? old : next) ?? old!
  return <article>
    <header>
      <h3>{diagram.title}</h3>
      {status && <small data-change={status} aria-label={status + ' diagram'}>
        {status === 'Added' ? '+' : status === 'Removed' ? '−' : 'Δ'} {status}
      </small>}
    </header>
    {linksChanged && <small className="revision-links">Passage links changed</small>}
    {status === 'Modified' && old && next && <>
      <div className="revision-switch">
        <button aria-pressed={previous} onClick={() => setPrevious(true)}>Previous</button>
        <button aria-pressed={!previous} onClick={() => setPrevious(false)}>Current</button>
        <CanvasAction icon="full-screen" label="Compare side by side" onClick={() => { setExpanded(true); dialog.current?.showModal() }} />
      </div>
      <dialog className="revision-split" aria-label="Diagram comparison" ref={dialog} onClose={() => setExpanded(false)} onKeyDown={event => event.stopPropagation()}>
        <CanvasAction icon="close" label="Close comparison" onClick={() => dialog.current?.close()} />
        {expanded && <div>
          <section><strong>Previous · {old.title}</strong><VisualPreview diagram={old} /></section>
          <section><strong>Current · {next.title}</strong><VisualPreview diagram={next} /></section>
        </div>}
      </dialog>
    </>}
    <VisualPreview diagram={diagram} />
  </article>
}

export function RevisionComparison({ snapshot, schema, current, title, host, openDiagrams }: {
  snapshot: Y.Doc
  schema: Schema
  current: { bytes: Uint8Array; title: string }
  title: string
  host: HTMLElement | null
  openDiagrams: () => void
}) {
  const body = useRef<HTMLDivElement>(null)
  const result = useMemo(() => {
    const latest = new Y.Doc()
    try {
      Y.applyUpdate(latest, current.bytes)
      const before = yXmlFragmentToProseMirrorRootNode(snapshot.getXmlFragment('body'), schema)
      const after = yXmlFragmentToProseMirrorRootNode(latest.getXmlFragment('body'), schema)
      return { before, after, visuals: compareVisuals(snapshot, latest) }
    } finally {
      latest.destroy()
    }
  }, [current, snapshot, schema])
  const { before, after, visuals } = result
  useLayoutEffect(() => {
    body.current!.replaceChildren(renderDiff(before, after))
  }, [before, after])
  const changed = visuals.filter(item => item.status || item.linksChanged).length
  const visualSummary = changed + (changed === 1 ? ' diagram changed' : ' diagrams changed')
  return <>
    <article className="document-content revision-comparison" aria-label="Revision comparison">
      <div className="revision-summary" role="status">
        Selected revision → Current version
        {changed > 0 && (host ? <span>{visualSummary}</span> : <button onClick={openDiagrams}>{visualSummary}</button>)}
        {!changed && title === current.title && before.eq(after) && <span>No changes</span>}
      </div>
      {title !== current.title && <h2 aria-label="Title change">
        <del className="revision-removed">{title}</del>{' '}<ins className="revision-added">{current.title}</ins>
      </h2>}
      <div ref={body} className="rich-document" />
    </article>
    {host && createPortal(<>
      <header className="document-diagram-heading"><h2>Diagrams <span>{visuals.length}</span></h2></header>
      <div className="document-diagram-list" aria-label="Diagram changes">
        {!visuals.length && <p>No diagrams in either version.</p>}
        {visuals.map(item => <VisualChange key={item.id} item={item} />)}
      </div>
    </>, host)}
  </>
}
