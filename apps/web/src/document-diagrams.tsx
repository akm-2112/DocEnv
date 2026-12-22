import { ActiveDraft, type DrawingDraft, type MermaidDraft as Draft } from './document-draft'
import type { Transaction } from '@tiptap/pm/state'
import type { Editor } from '@tiptap/react'
import { useContext, lazy, Suspense, useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import type { Doc } from 'yjs'
import { ReviewLink } from './project-visual-links'
import { CanvasAction } from './canvas-action'
import { DiagramPreview } from './diagram-preview'
import { acceptedImages } from './document-images'
import { DiagramConnections } from './diagram-connections'
import { DiagramAddMenu } from './diagram-add-menu'
import {
  diagramDecorations, readDiagramLinks, resolveDiagramRange, selectedDiagramRange, showDiagramLinks,
  type Diagram, type DiagramLink, type DiagramRange, type DrawingDiagram,
} from './document-diagram-links'
import { DocumentToolbar } from './document-toolbar'
import { MermaidPreview } from './mermaid-preview'

function loadDrawing() {
  const browser = window as Window & { EXCALIDRAW_ASSET_PATH?: string }
  browser.EXCALIDRAW_ASSET_PATH = new URL(`${import.meta.env.BASE_URL}excalidraw/`, browser.location.origin).href
  return import('./document-drawing')
}

const DrawingEditor = lazy(() => loadDrawing().then(module => ({ default: module.DrawingEditor })))
const DrawingPreview = lazy(() => loadDrawing().then(module => ({ default: module.DrawingPreview })))

type LinkDraft = { range: DiagramRange; diagramId: string; linkId?: string }

export function DocumentDiagrams({ local, preview, visualsOnly, uploadImage, editor, document, title, editable, host, paneOpen, openPane, openLinkedDiagrams, showPassage, onDrawingDirtyChange }: {
  local?: boolean
  preview?: boolean
  visualsOnly?: boolean
  uploadImage?: (files: FileList, add: (src: string, title: string) => void) => Promise<void>
  editor: Editor
  document: Doc
  title: string
  editable: boolean
  host: HTMLElement | null
  paneOpen: boolean
  openPane: () => void
  openLinkedDiagrams: () => boolean
  showPassage: () => void
  onDrawingDirtyChange: (dirty: boolean) => void
}) {
  const diagrams = document.getMap<Diagram>('diagrams')
  const anchors = document.getMap<DiagramLink>('diagramLinks')
  const [ordered, setOrdered] = useState<[string, Diagram][]>([])
  const [importing, setImporting] = useState(false)
  const imageInput = useRef<HTMLInputElement>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const editorDraft = useContext(ActiveDraft)
  const capture = preview ? null : editorDraft
  const [drawing, setDrawing] = useState<DrawingDraft | null>(() => capture?.recovery?.drawing ?? null)
  const [draft, setDraft] = useState<Draft | null>(() => capture?.recovery?.mermaid ?? null)
  useLayoutEffect(() => {
    if (!capture) return
    capture.drawing = drawing ?? undefined
    capture.mermaid = draft ?? undefined
    capture.recovery = undefined
    return () => {
      capture.drawing = undefined
      capture.mermaid = undefined
    }
  }, [capture, drawing, draft])
  useEffect(() => {
    if (!drawing) onDrawingDirtyChange(Boolean(draft || importing))
  }, [draft, drawing, importing, onDrawingDirtyChange])
  const [linkDraft, setLinkDraft] = useState<LinkDraft | null>(null)
  const review = useContext(ReviewLink)
  const requested = useRef(preview ? null : review)
  const [follow, setFollow] = useState(!review || Boolean(preview))
  const [error, setError] = useState('')
  const [jump, setJump] = useState<{ id: string; linkId?: string; focus?: boolean } | null>(null)
  const [active, setActive] = useState<typeof jump>(null)
  const [links, setLinks] = useState<{ id: string; diagramId: string; passage: string }[]>([])
  const [manage, setManage] = useState<string | null>(null)
  const [hovered, setHovered] = useState<string | null>(null)
  const [focused, setFocused] = useState<string | null>(null)
  const highlighted = paneOpen && !drawing ? hovered ?? focused : null
  const resumeFollow = useRef(false)
  const passageScroll = useRef<number | null>(null)
  const list = useRef<HTMLDivElement>(null)
  const diagramElements = useRef(new Map<string, HTMLElement>())
  const openPaneRef = useRef(openPane)
  useLayoutEffect(() => { openPaneRef.current = openPane }, [openPane])

  useEffect(() => {
    if (!paneOpen || drawing) {
      setHovered(null)
      setFocused(null)
    }
  }, [paneOpen, drawing])

  useEffect(() => {
    let frame = 0
    function refresh() {
      frame = 0
      if (editor.isDestroyed) return
      const entries = new Map(diagrams)
      const links = readDiagramLinks(editor, document, entries)
      if (requested.current) {
        const link = anchors.get(requested.current)
        if (link && 'needsRelinking' in link && entries.has(link.diagramId)) {
          setJump({ id: link.diagramId, linkId: requested.current, focus: true })
        } else {
          setError('This link is no longer waiting for review.')
        }
        requested.current = null
      }
      const first = links[0]
      if (first && openLinkedDiagrams()) setJump({ id: first.diagramId, linkId: first.id })
      setLinks(links.map(({ id, diagramId, from, to }) => ({
        id, diagramId, passage: editor.state.doc.textBetween(from, Math.min(to, from + 160), ' '),
      })))
      // Standalone repository diagrams can precede linked ones.
      const sourceIds = [...entries].flatMap(([id, diagram]) =>
        'sourceOrder' in diagram && diagram.sourceOrder !== undefined ? [{ id, order: diagram.sourceOrder }] : [],
      ).sort((a, b) => a.order - b.order).map(item => item.id)
      const diagramIds = new Set([...sourceIds, ...links.map(link => link.diagramId), ...[...entries.keys()].sort()])
      setOrdered([...diagramIds].flatMap(id => {
        const diagram = entries.get(id)
        return diagram ? [[id, diagram] as [string, Diagram]] : []
      }))
      showDiagramLinks(editor, links, entries, highlighted, (id, linkId) => {
        openPaneRef.current()
        setJump({ id, linkId, focus: true })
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
  }, [editor, document, diagrams, anchors, openLinkedDiagrams, highlighted])

  function deleteDiagram(id: string, title: string) {
    if (!editable || !window.confirm(`Delete “${title}” and all its links for everyone? The document text will stay.`)) return
    document.transact(() => {
      anchors.forEach((link, key) => { if (link.diagramId === id) anchors.delete(key) })
      diagrams.delete(id)
    })
    if (draft?.id === id) setDraft(null)
    if (linkDraft?.diagramId === id) setLinkDraft(null)
    setManage(null)
  }

  function beginDiagram() {
    openPane()
    if (drawing) {
      setError('Save or cancel the drawing before adding a Mermaid diagram.')
      return
    }
    setLinkDraft(null)
    setError('')
    setDraft({ title: '', source: '' })
  }

  function beginDrawing(id?: string, original?: DrawingDiagram) {
    openPane()
    if (drawing || importing) return
    setDraft(null)
    setLinkDraft(null)
    setError('')
    setDrawing({ id, original })
  }

  async function importExcalidraw(file: File) {
    if (!editable || drawing || importing) return
    setImporting(true)
    setError('')
    try {
      const { importDrawing } = await loadDrawing()
      const original = await importDrawing(file)
      if (editor.isDestroyed) return
      setDraft(null)
      setLinkDraft(null)
      onDrawingDirtyChange(true)
      setDrawing({ original, imported: true })
    } catch (cause) {
      if (!editor.isDestroyed) setError(cause instanceof Error ? cause.message : 'Couldn’t import this drawing.')
    } finally {
      if (!editor.isDestroyed) setImporting(false)
    }
  }

  function cancelDrawing() {
    if (drawing?.id) setJump({ id: drawing.id })
    setDrawing(null)
    setError('')
    onDrawingDirtyChange(false)
  }

  function saveDrawing(diagram: DrawingDiagram) {
    if (!editable || !drawing) return 'Edit access is required to save a drawing.'
    if (!drawing.id && diagrams.size >= 50) return 'This document already has 50 diagrams.'
    if (drawing.id) {
      const saved = diagrams.get(drawing.id)
      if (!saved || !('scene' in saved) || saved.scene !== drawing.original?.scene || saved.title !== drawing.original.title) {
        return 'Someone saved a newer version of this drawing. Cancel and reopen it to see their changes.'
      }
    }
    const id = drawing.id ?? crypto.randomUUID()
    diagrams.set(id, diagram)
    cancelDrawing()
    setJump({ id })
  }

  function beginLink(preferredId?: string, repairId?: string) {
    openPane()
    if (drawing) {
      setError('Save or cancel the drawing before linking a passage.')
      return
    }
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
    if (existing && visualsOnly) {
      setError('This passage is already linked. Choose a different passage.')
      return
    }
    const link = { range, diagramId: existing?.diagramId ?? '', linkId: repairId ?? existing?.id }
    if (preferredId) saveLink({ ...link, diagramId: preferredId })
    else setLinkDraft(link)
  }

  function saveDiagram(event: FormEvent) {
    event.preventDefault()
    if (!editable || !draft) return
    const { id, title, source, original } = draft
    if (id && original) {
      const current = diagrams.get(id)
      if (!current || !('source' in current) || current.title !== original.title || current.source !== original.source) {
        setError('This diagram changed. Save again to keep your draft as a separate diagram.')
        setDraft({ title, source })
        return
      }
    }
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

  function saveLink({ linkId, range, diagramId }: LinkDraft) {
    if (!editable || !diagrams.has(diagramId)) return
    if (visualsOnly && linkId) {
      const current = anchors.get(linkId)
      if (!current || current.diagramId !== diagramId || !('needsRelinking' in current)) {
        setError('This link has already changed. Check the current connections.')
        return
      }
    }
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
    const id = linkId ?? crypto.randomUUID()
    anchors.set(id, { ...range, diagramId })
    setLinkDraft(null)
    setError('')
    if (linkDraft) setJump({ id: diagramId, linkId: id })
    else setActive({ id: diagramId, linkId: id })
  }

  useLayoutEffect(() => {
    if (!host || !paneOpen || !jump || !list.current) return
    const item = diagramElements.current.get(jump.id)
    if (!item) return
    list.current.scrollTop = item.offsetTop
    if (jump.focus) {
      const review = item.querySelector<HTMLDetailsElement>(`details[data-review-id="${jump.linkId}"]`)
      if (review) {
        review.open = true
        review.querySelector('summary')?.focus({ preventScroll: true })
        list.current.scrollTop += review.getBoundingClientRect().top - list.current.getBoundingClientRect().top - 12
      } else item.querySelector('h3')?.focus({ preventScroll: true })
    }
    setActive({ id: jump.id, linkId: jump.linkId })
    setJump(null)
  }, [host, paneOpen, jump, ordered])

  useEffect(() => {
    const page = editor.view.dom.closest('.canvas-document-page')
    if (!page || !host || !paneOpen || !follow || drawing) return

    function track() {
      if (!page || !list.current || draft || linkDraft) return
      if (passageScroll.current === page.scrollTop) return
      passageScroll.current = null
      const top = page.getBoundingClientRect().top + (page.querySelector('.document-toolbar')?.clientHeight ?? 0) + 40
      const passages = [...page.querySelectorAll<HTMLElement>('[data-diagram-id]')]
      const atEnd = page.scrollTop > 0 && page.scrollHeight - page.clientHeight - page.scrollTop <= 2
      const passage = atEnd ? passages.at(-1) :
        passages.reverse().find(element => element.getBoundingClientRect().top <= top) ?? passages.at(-1)
      const id = passage?.dataset.diagramId
      if (id && (resumeFollow.current || passage.dataset.linkId !== active?.linkId)) {
        setJump({ id, linkId: passage.dataset.linkId })
      }
    }
    if (resumeFollow.current && page.clientHeight) {
      passageScroll.current = null
      track()
      resumeFollow.current = false
    }
    page.addEventListener('scroll', track, { passive: true })
    return () => page.removeEventListener('scroll', track)
  }, [editor, host, paneOpen, follow, drawing, draft, linkDraft, active])

  function previewPassage(target: { from: number; to: number }) {
    setFollow(false)
    showPassage()
    requestAnimationFrame(() => {
      if (editor.isDestroyed) return
      const view = editor.view
      const page = view.dom.closest('.canvas-document-page')
      if (!page) return
      // Read-only ProseMirror views don't paint a programmatic text selection.
      const start = view.domAtPos(target.from), end = view.domAtPos(target.to)
      window.getSelection()?.setBaseAndExtent(start.node, start.offset, end.node, end.offset)
      const top = view.coordsAtPos(target.from).top
      page.scrollTop += top - page.getBoundingClientRect().top - page.clientHeight / 3
    })
  }

  function jumpToPassage(id: string) {
    const page = editor.view.dom.closest('.canvas-document-page')
    if (!page) return
    const passages = [...page.querySelectorAll<HTMLElement>('[data-diagram-id]')]
      .filter(node => node.dataset.diagramId === id)
    const target = passages.find(node => node.dataset.linkId === active?.linkId) ?? passages[0]
    if (!target) return
    const linkId = target.dataset.linkId
    setActive({ id, linkId })
    showPassage()
    // The phone document tab needs to be visible before measuring the passage.
    requestAnimationFrame(() => {
      if (!target.isConnected) return
      const toolbar = page.querySelector('.document-toolbar')?.clientHeight ?? 0
      page.scrollTop += target.getBoundingClientRect().top - page.getBoundingClientRect().top - toolbar - 32
      passageScroll.current = page.scrollTop
      const marker = [...page.querySelectorAll<HTMLButtonElement>('.document-diagram-marker')]
        .find(button => button.dataset.linkId === linkId)
      marker?.focus({ preventScroll: true })
    })
  }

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
    {!preview && <DocumentToolbar editor={editor} title={title} editable={editable && !visualsOnly}
      onAddDiagram={beginDiagram} onDrawDiagram={() => beginDrawing()} onLinkDiagram={() => beginLink()} diagramSources={ordered.map(([, diagram]) => diagram)}
      onImportDiagrams={importDiagrams} />}
    {host && (paneOpen || drawing) && createPortal(
      <>
        <header className="document-diagram-heading">
          <h2>Diagrams <span>{ordered.length}</span></h2>
          <label title={follow ? "Pause following" : "Resume following"}><input type="checkbox" aria-label="Follow reading" checked={follow} onChange={event => {
            resumeFollow.current = event.target.checked
            setFollow(event.target.checked)
          }} /> {follow ? 'Following' : 'Paused'}</label>
          {editable && !drawing && !importing && <DiagramAddMenu
            onImage={visualsOnly && !local ? () => imageInput.current?.click() : undefined}
            onMermaid={visualsOnly ? undefined : beginDiagram} onDraw={() => beginDrawing()} onImport={() => fileInput.current?.click()} />}
          {editable && visualsOnly && !local && <input ref={imageInput} type="file" accept={acceptedImages.join(',')} hidden onChange={event => {
            const files = event.currentTarget.files
            if (files?.length && diagrams.size < 50) {
              setError('')
              void uploadImage?.(files, (src, title) => {
                if (diagrams.size >= 50) return setError('This document already has 50 diagrams.')
                const id = crypto.randomUUID()
                diagrams.set(id, { type: 'image', src, title })
                setJump({ id })
              })
            } else if (files?.length) setError('This document already has 50 diagrams.')
            event.currentTarget.value = ''
          }} />}
          {editable && <input ref={fileInput} type="file" accept=".excalidraw" hidden onChange={event => {
            const file = event.currentTarget.files?.[0]
            event.currentTarget.value = ''
            if (file) void importExcalidraw(file)
          }} />}
        </header>
        {importing && <p role="status">Opening drawing…</p>}
        {error && <p className="document-diagram-error" role="alert">{error}</p>}
        {editable && drawing && (
          <Suspense fallback={<p role="status">Loading drawing tools…</p>}>
            <DrawingEditor local={local} original={drawing.resume ?? drawing.original} imported={Boolean(drawing.resume || drawing.imported)} onSave={saveDrawing} onCancel={cancelDrawing}
              onDirtyChange={onDrawingDirtyChange} />
          </Suspense>
        )}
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
          <div className="document-diagram-form" role="group" aria-label="Diagram for this passage">
            <strong>Choose a diagram to link</strong>
            {ordered.map(([id, diagram], index) => (
              <button key={id} type="button" autoFocus={index === 0} aria-pressed={linkDraft.diagramId === id}
                onClick={() => saveLink({ ...linkDraft, diagramId: id })}>{diagram.title}</button>
            ))}
            <div>
              {linkDraft.linkId && <button type="button" onClick={() => {
                if (linkDraft.linkId) anchors.delete(linkDraft.linkId)
                setLinkDraft(null)
                setError('')
              }}>Remove link</button>}{' '}
              <button type="button" onClick={() => { setLinkDraft(null); setError('') }}>Cancel</button>
            </div>
          </div>
        )}
        <div className="document-diagram-list" ref={list} tabIndex={0} aria-label="Document diagrams"
          onWheel={() => setFollow(false)} onTouchMove={() => setFollow(false)}
          onKeyDown={event => {
            if (['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End'].includes(event.key)) setFollow(false)
          }}>
          {!ordered.length && <p>No diagrams yet.</p>}
          {ordered.map(([id, diagram]) => {
            const writable = editable && !(visualsOnly && 'source' in diagram)
            const unresolved = [...anchors].filter(([, link]) => link.diagramId === id && 'needsRelinking' in link)
            const passages = links.filter(link => link.diagramId === id)
            return (
              <article key={id} tabIndex={passages.length > 0 ? 0 : undefined}
                onMouseEnter={() => setHovered(id)} onMouseLeave={() => setHovered(null)}
                onFocus={() => setFocused(id)}
                onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setFocused(null) }}
                data-highlighted={highlighted === id || undefined}
                aria-current={active?.id === id || undefined} ref={element => {
                  if (element) diagramElements.current.set(id, element)
                  else diagramElements.current.delete(id)
                }}>
                {highlighted === id && passages.length > 0 &&
                  <DiagramConnections card={diagramElements.current.get(id)} links={links} />}
                <header>
                  <div className="diagram-caption">
                    <small>{'source' in diagram ? 'Mermaid' : 'src' in diagram ? 'Image' : 'Excalidraw'}</small>
                    <h3 tabIndex={-1}>{diagram.title}</h3>
                  </div>
                  <div className="diagram-card-actions">
                    {passages.length > 0 && <CanvasAction icon="passage" label="Jump to passage" onClick={() => jumpToPassage(id)} />}
                    {local && 'scene' in diagram && <CanvasAction icon="download" label="Download drawing"
                      onClick={async () => (await loadDrawing()).downloadDrawing(diagram.title, JSON.parse(diagram.scene))} />}
                    {writable && !unresolved.length && <CanvasAction icon="link-diagram" label="Link selected passage" onClick={() => beginLink(id)} />}
                    {writable && !('src' in diagram) && <CanvasAction icon="edit" label={`Edit diagram: ${diagram.title}`} onClick={() => {
                        if ('scene' in diagram) beginDrawing(id, diagram)
                        else { setLinkDraft(null); setError(''); setDraft({ ...diagram, id, original: diagram }) }
                      }} />}
                    {writable && passages.length > 0 && <CanvasAction icon="more" label="Manage diagram" aria-expanded={manage === id}
                      onClick={() => setManage(manage === id ? null : id)} />}
                    {writable && <CanvasAction icon="trash" label="Delete diagram" onClick={() => deleteDiagram(id, diagram.title)} />}
                  </div>
                </header>
                {writable && manage === id && passages.length > 0 && <div className="diagram-management">
                  {passages.map(link => {
                    const passage = link.passage
                    return <div key={link.id}>
                      <span title={passage}>{passage}</span>
                      <CanvasAction icon="unlink" label="Unlink passage" onClick={() => {
                        if (anchors.get(link.id)?.diagramId === id && window.confirm('Unlink this passage? The text and diagram will stay.')) {
                          anchors.delete(link.id)
                          if (linkDraft?.linkId === link.id) setLinkDraft(null)
                        }
                      }} />
                    </div>
                  })}
                </div>}
                {unresolved.map(([linkId, link]) => 'needsRelinking' in link && (
                  <details key={linkId} data-review-id={linkId} className="passage-review">
                    <summary>Needs relinking{writable && ' · Review passage'}</summary>
                    {link.original && <blockquote>{link.original}</blockquote>}
                    {writable && <>
                      {link.suggestions?.map((range, index) => {
                        const target = resolveDiagramRange(editor, document, range)
                        if (!target) return null
                        const text = editor.state.doc.textBetween(target.from, target.to, ' ')
                        return <div key={index}>
                          <strong>Suggestion {index + 1}</strong>
                          <p>{text}</p>
                          <button type="button" onClick={() => previewPassage(target)}>Show in document</button>
                          <button type="button" onClick={() => saveLink({ linkId, diagramId: id, range })}>Use passage</button>
                        </div>
                      })}
                      <button type="button" onClick={() => beginLink(id, linkId)}>Link selected text</button>
                      <button type="button" onClick={() => {
                        if (anchors.get(linkId) === link && window.confirm('Remove this unresolved link and keep the visual?')) {
                          anchors.delete(linkId)
                        }
                      }}>Remove link</button>
                    </>}
                  </details>
                ))}
                <VisualPreview diagram={diagram} />
              </article>
            )
          })}
        </div>
      </>, host)}
  </>
}

export function VisualPreview({ diagram }: { diagram: Diagram }) {
  if ('src' in diagram) return <DiagramPreview url={diagram.src} title={diagram.title} />
  return 'source' in diagram ? <MermaidPreview source={diagram.source} title={diagram.title} /> :
    <Suspense fallback={<p role="status">Loading drawing preview…</p>}>
      <DrawingPreview scene={diagram.scene} title={diagram.title} />
    </Suspense>
}
