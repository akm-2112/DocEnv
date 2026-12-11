import type { Transaction } from '@tiptap/pm/state'
import type { Editor } from '@tiptap/react'
import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import type { Doc } from 'yjs'
import {
  diagramDecorations, readDiagramLinks, resolveDiagramRange, selectedDiagramRange, showDiagramLinks,
  type Diagram, type DiagramRange,
} from './document-diagram-links'
import { DocumentToolbar } from './document-toolbar'
import { MermaidPreview } from './mermaid-preview'

type Draft = { id?: string; title: string; source: string }
type LinkDraft = { range: DiagramRange; diagramId: string; linkId?: string }

export function DocumentDiagrams({ editor, document, title, editable, host, openPane }: {
  editor: Editor
  document: Doc
  title: string
  editable: boolean
  host: HTMLElement | null
  openPane: () => void
}) {
  const diagrams = document.getMap<Diagram>('diagrams')
  const anchors = document.getMap<DiagramRange & { diagramId: string }>('diagramLinks')
  const [ordered, setOrdered] = useState<[string, Diagram][]>([])
  const [draft, setDraft] = useState<Draft | null>(null)
  const [linkDraft, setLinkDraft] = useState<LinkDraft | null>(null)
  const [follow, setFollow] = useState(true)
  const [error, setError] = useState('')
  const [jump, setJump] = useState<{ id: string } | null>(null)
  const list = useRef<HTMLDivElement>(null)
  const diagramElements = useRef(new Map<string, HTMLElement>())
  const openPaneRef = useRef(openPane)
  useLayoutEffect(() => { openPaneRef.current = openPane }, [openPane])

  useEffect(() => {
    let frame = 0
    function refresh() {
      frame = 0
      if (editor.isDestroyed) return
      const entries = new Map(diagrams)
      const links = readDiagramLinks(editor, document, entries)
      const diagramIds = new Set([...links.map(link => link.diagramId), ...[...entries.keys()].sort()])
      setOrdered([...diagramIds].flatMap(id => {
        const diagram = entries.get(id)
        return diagram ? [[id, diagram] as [string, Diagram]] : []
      }))
      showDiagramLinks(editor, links, entries, (id) => {
        openPaneRef.current()
        setJump({ id })
      })
    }
    function schedule() {
      if (!frame) frame = requestAnimationFrame(refresh)
    }
    diagrams.observe(schedule)
    anchors.observe(schedule)
    editor.on('transaction', onTransaction)
    function onTransaction({ transaction }: { transaction: Transaction }) {
      if (transaction.docChanged && !transaction.getMeta(diagramDecorations)) schedule()
    }
    schedule()
    return () => {
      cancelAnimationFrame(frame)
      diagrams.unobserve(schedule)
      anchors.unobserve(schedule)
      editor.off('transaction', onTransaction)
    }
  }, [editor, document, diagrams, anchors])

  function beginDiagram() {
    openPane()
    setLinkDraft(null)
    setError('')
    setDraft({ title: '', source: '' })
  }

  function beginLink() {
    openPane()
    setDraft(null)
    setLinkDraft(null)
    const range = selectedDiagramRange(editor, document)
    if (!range || !diagrams.size) {
      setError(!diagrams.size ? 'Add a diagram first.' : 'Select text in one paragraph, or place the cursor in a paragraph.')
      return
    }
    const selection = resolveDiagramRange(editor, document, range)
    if (!selection) return
    const existing = readDiagramLinks(editor, document, new Map(diagrams)).find(link =>
      link.from === selection.from && link.to === selection.to)
    setError('')
    setLinkDraft({ range, diagramId: existing?.diagramId ?? ordered[0]?.[0] ?? '', linkId: existing?.id })
  }

  function saveDiagram(event: FormEvent) {
    event.preventDefault()
    if (!editable || !draft) return
    const { id, title, source } = draft
    if ((!id && diagrams.size >= 50) || !title.trim() || !source.trim()) {
      setError(diagrams.size >= 50 && !id ? 'This document already has 50 diagrams.' : 'Enter a title and Mermaid source.')
      return
    }
    if (/[\u0000\uD800-\uDFFF]/u.test(title + source)) {
      setError('The diagram contains unsupported characters.')
      return
    }
    const key = id ?? crypto.randomUUID()
    diagrams.set(key, { title: title.trim(), source })
    setDraft(null)
    setError('')
    setJump({ id: key })
  }

  function saveLink(event: FormEvent) {
    event.preventDefault()
    if (!editable || !linkDraft || !diagrams.has(linkDraft.diagramId)) return
    const { linkId, range, diagramId } = linkDraft
    const selection = resolveDiagramRange(editor, document, range)
    if (!selection) {
      setError('That passage changed. Select it again to add a link.')
      return
    }
    const overlapping = readDiagramLinks(editor, document, new Map(diagrams)).find(link =>
      link.id !== linkId && link.from < selection.to && link.to > selection.from)
    if (overlapping || (!linkId && anchors.size >= 250)) {
      setError(overlapping ? 'This selection overlaps an existing diagram link.' : 'This document already has 250 diagram links.')
      return
    }
    anchors.set(linkId ?? crypto.randomUUID(), { ...range, diagramId })
    setLinkDraft(null)
    setError('')
    setJump({ id: diagramId })
  }

  useLayoutEffect(() => {
    if (!host || !jump || !list.current) return
    const item = diagramElements.current.get(jump.id)
    if (!item) return
    list.current.scrollTop = item.offsetTop
    setJump(null)
  }, [host, jump, ordered])

  useEffect(() => {
    const page = editor.view.dom.closest('.canvas-document-page')
    if (!page || !host || !follow) return
    let active: string | undefined
    function track() {
      if (!page || !list.current || draft || linkDraft) return
      const top = page.getBoundingClientRect().top + (page.querySelector('.document-toolbar')?.clientHeight ?? 0) + 40
      const passages = [...page.querySelectorAll<HTMLElement>('[data-diagram-id]')]
      const atEnd = page.scrollTop > 0 && page.scrollHeight - page.clientHeight - page.scrollTop <= 2
      const passage = atEnd ? passages.at(-1) :
        passages.reverse().find(element => element.getBoundingClientRect().top <= top) ?? passages.at(-1)
      const id = passage?.dataset.diagramId
      if (id && id !== active) {
        active = id
        setJump({ id })
      }
    }
    page.addEventListener('scroll', track, { passive: true })
    return () => page.removeEventListener('scroll', track)
  }, [editor, host, follow, draft, linkDraft])

  function importDiagrams(sources: string[]) {
    const firstNumber = diagrams.size + 1
    document.transact(() => {
      sources.forEach((source, index) => {
        diagrams.set(crypto.randomUUID(), { title: `Mermaid diagram ${firstNumber + index}`, source })
      })
    })
    openPane()
  }

  return <>
    <DocumentToolbar editor={editor} title={title} editable={editable}
      onAddDiagram={beginDiagram} onLinkDiagram={beginLink} diagramSources={ordered.map(([, diagram]) => diagram)}
      onImportDiagrams={importDiagrams} />
    {host && createPortal(
      <>
        <header className="document-diagram-heading">
          <h2>Diagrams</h2>
          <label><input type="checkbox" checked={follow} onChange={event => setFollow(event.target.checked)} /> Follow reading</label>
          {editable && <button type="button" aria-label="Add Mermaid diagram" title="Add Mermaid diagram" onClick={beginDiagram}>＋</button>}
        </header>
        {error && <p className="document-diagram-error" role="alert">{error}</p>}
        {editable && draft && (
          <form className="document-diagram-form" onSubmit={saveDiagram}>
            <label>Diagram title<input value={draft.title} autoFocus required maxLength={120}
              onChange={event => setDraft({ ...draft, title: event.target.value })} /></label>
            <label>Mermaid source<textarea value={draft.source} required maxLength={16_000} rows={5}
              placeholder={'flowchart LR\n  A --> B'} onChange={event => setDraft({ ...draft, source: event.target.value })} /></label>
            <div><button type="submit">Save diagram</button> <button type="button" onClick={() => { setDraft(null); setError('') }}>Cancel</button></div>
          </form>
        )}
        {editable && linkDraft && (
          <form className="document-diagram-form" onSubmit={saveLink}>
            <label>Diagram for this passage<select autoFocus required value={linkDraft.diagramId}
              onChange={event => setLinkDraft({ ...linkDraft, diagramId: event.target.value })}>
              {ordered.map(([id, diagram]) => <option key={id} value={id}>{diagram.title}</option>)}
            </select></label>
            <div><button type="submit">Link passage</button>{' '}
              {linkDraft.linkId && <button type="button" onClick={() => {
                if (linkDraft.linkId) anchors.delete(linkDraft.linkId)
                setLinkDraft(null)
                setError('')
              }}>Remove link</button>}{' '}
              <button type="button" onClick={() => { setLinkDraft(null); setError('') }}>Cancel</button>
            </div>
          </form>
        )}
        <div className="document-diagram-list" ref={list} tabIndex={0} aria-label="Document diagrams"
          onWheel={() => setFollow(false)} onTouchMove={() => setFollow(false)}
          onKeyDown={event => {
            if (['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End'].includes(event.key)) setFollow(false)
          }}>
          {!ordered.length && <p>No diagrams yet.</p>}
          {ordered.map(([id, diagram]) => (
            <article key={id} ref={element => {
              if (element) diagramElements.current.set(id, element)
              else diagramElements.current.delete(id)
            }}>
              <header><h3>{diagram.title}</h3>
                {editable && <button type="button" className="document-diagram-edit" aria-label={`Edit diagram: ${diagram.title}`}
                  title="Edit Mermaid source" onClick={() => { setLinkDraft(null); setError(''); setDraft({ ...diagram, id }) }}>✎</button>}
              </header>
              <MermaidPreview source={diagram.source} title={diagram.title} />
            </article>
          ))}
        </div>
      </>, host)}
  </>
}
