import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'

const headingSelector = '.rich-document :is(h1, h2, h3, h4, h5, h6)'
function readingInset(scroller: HTMLElement) {
  const toolbar = scroller.querySelector<HTMLElement>('.document-toolbar')
  return (toolbar?.offsetHeight ?? 0) + 24
}
export const narrowOutlineQuery = '(max-width: 900px)'

type Heading = { id?: string; node: HTMLElement; title: string; level: number }
type Branch = Heading & { children: Branch[] }
type Outline = { headings: Heading[]; current: HTMLElement | null }

function headingTitle(node: HTMLElement) {
  const copy = node.cloneNode(true) as HTMLElement
  copy.querySelectorAll('.collaboration-carets__caret, [aria-hidden="true"]').forEach((child) => child.remove())
  return copy.textContent?.trim() ?? ''
}

function editorScale(scroller: HTMLElement) {
  const editor = scroller.closest('.canvas-document')
  const transform = editor && getComputedStyle(editor).transform
  return transform && transform !== 'none' ? new DOMMatrixReadOnly(transform).d : 1
}

export type PaneTab = 'documents' | 'outline'

export function DocumentOutline({ page, sidebarOpen, sheetOpen, onSheetClose, tab, onTab, explorer, onHistory }: {
  tab: PaneTab
  onTab: (tab: PaneTab) => void
  explorer: ReactNode
  onHistory?: () => void
  page: RefObject<HTMLDivElement | null>
  sidebarOpen: boolean
  sheetOpen: boolean
  onSheetClose: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [outline, setOutline] = useState<Outline>({ headings: [], current: null })

  useEffect(() => {
    const scroller = page.current
    if (!scroller) return
    let frame = 0
    let headings: Heading[] = []
    let needsScan = true
    let editor: Element | null = null

    function update() {
      frame = 0
      if (!scroller) return
      if (needsScan) {
        needsScan = false
        headings = Array.from(scroller.querySelectorAll<HTMLElement>(headingSelector)).flatMap((node) => {
          const title = headingTitle(node)
          return [{ node, id: node.dataset.sectionId, title: title || 'Untitled section', level: Number(node.tagName[1]) }]
        })
        const nextEditor = scroller.querySelector('.rich-document')
        if (editor !== nextEditor) {
          if (editor) geometry.unobserve(editor)
          if (nextEditor) geometry.observe(nextEditor)
          editor = nextEditor
        }
      }

      const bounds = scroller.getBoundingClientRect()
      const top = bounds.top + readingInset(scroller) * editorScale(scroller) + 2
      const atEnd = scroller.scrollTop > 0 && scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop <= 2
      let current: HTMLElement | null = (atEnd ? headings.at(-1) : headings[0])?.node ?? null
      if (!atEnd) {
        for (let index = headings.length - 1; index >= 0; index--) {
          if (headings[index].node.getBoundingClientRect().top > top) continue
          current = headings[index].node
          break
        }
      }
      setOutline((previous) => previous.current === current && previous.headings.length === headings.length &&
        previous.headings.every((item, index) => item.node === headings[index].node && item.id === headings[index].id && item.title === headings[index].title && item.level === headings[index].level)
        ? previous : { headings, current })
    }

    function schedule() {
      if (!frame) frame = requestAnimationFrame(update)
    }

    const geometry = new ResizeObserver(schedule)
    const changes = new MutationObserver(() => { needsScan = true; schedule() })
    geometry.observe(scroller)
    changes.observe(scroller, { attributes: true, attributeFilter: ['data-section-id'], childList: true, subtree: true, characterData: true })
    scroller.addEventListener('scroll', schedule, { passive: true })
    schedule()
    return () => {
      cancelAnimationFrame(frame)
      geometry.disconnect()
      changes.disconnect()
      scroller.removeEventListener('scroll', schedule)
    }
  }, [page])

  useEffect(() => {
    const sheet = dialog.current
    if (!sheet) return
    if (sheetOpen && !sheet.open) sheet.showModal()
    else if (!sheetOpen && sheet.open) sheet.close()
  }, [sheetOpen])

  function jumpTo(node: HTMLElement) {
    const scroller = page.current
    if (!scroller || !scroller.contains(node)) return
    const bounds = scroller.getBoundingClientRect()
    const scale = editorScale(scroller)
    scroller.scrollTo({
      top: scroller.scrollTop + (node.getBoundingClientRect().top - bounds.top) / scale - readingInset(scroller),
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    })
  }

  const roots: Branch[] = []
  const stack: Branch[] = []
  for (const heading of outline.headings) {
    while (stack.length && stack.at(-1)!.level >= heading.level) stack.pop()
    const children = stack.at(-1)?.children ?? roots
    const branch: Branch = { ...heading, children: [] }
    children.push(branch)
    stack.push(branch)
  }

  function navigation(inSheet: boolean) {
    function list(branches: Branch[], depth: number): React.ReactNode {
      return <ul>
        {branches.map(({ node, id, title, children }, index) => <li key={id ?? index}>
          <button type="button" data-section-id={id} style={{ paddingInlineStart: `${0.55 + depth * 0.8}rem` }}
            aria-current={outline.current === node ? 'location' : undefined} onClick={() => {
              if (inSheet) {
                dialog.current?.close()
                onSheetClose()
              }
              jumpTo(node)
            }}>{title}</button>
          {children.length > 0 && list(children, depth + 1)}
        </li>)}
      </ul>
    }
    return <nav aria-label="On this page">
      {roots.length ? list(roots, 0) : <p>No headings yet.</p>}
    </nav>
  }

  const heading = tab === 'outline' ? 'On this page' : 'Documents'
  const tabs = <div className="document-pane-tabs" role="group" aria-label="Side panel">
    <button type="button" aria-pressed={tab === 'documents'} onClick={() => onTab('documents')}>Documents</button>
    <button type="button" aria-pressed={tab === 'outline'} onClick={() => onTab('outline')}>Outline</button>
    <button type="button" disabled={!onHistory} onClick={() => { onSheetClose(); onHistory?.() }}>History</button>
  </div>

  return (
    <>
      <aside className="document-outline document-outline-sidebar" hidden={!sidebarOpen}>
        <h2>{heading}</h2>
        {tabs}
        {tab === 'outline' ? navigation(false) : explorer}
      </aside>
      <dialog ref={dialog} className="document-outline document-outline-sheet" aria-label="Contents"
        onKeyDown={(event) => { if (event.key === 'Escape') event.stopPropagation() }}
        onCancel={(event) => { event.preventDefault(); onSheetClose() }}>
        <header>
          <h2>{heading}</h2>
          <button type="button" autoFocus onClick={onSheetClose}>Close contents</button>
        </header>
        {tabs}
        {tab === 'outline' ? navigation(true) : sheetOpen && explorer}
      </dialog>
    </>
  )
}
