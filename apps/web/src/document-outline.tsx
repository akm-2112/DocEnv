import { useEffect, useRef, useState, type RefObject } from 'react'

const headingSelector = '.rich-document :is(h1, h2, h3, h4, h5, h6)'
function readingInset(scroller: HTMLElement) {
  const toolbar = scroller.querySelector<HTMLElement>('.document-toolbar')
  return (toolbar?.offsetHeight ?? 0) + 24
}
export const narrowOutlineQuery = '(max-width: 900px)'

type Heading = { node: HTMLElement; title: string; level: number }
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

export function DocumentOutline({ page, sidebarOpen, sheetOpen, onSheetClose }: {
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
          return title ? [{ node, title, level: Number(node.tagName[1]) }] : []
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
        previous.headings.every((item, index) => item.node === headings[index].node && item.title === headings[index].title && item.level === headings[index].level)
        ? previous : { headings, current })
    }

    function schedule() {
      if (!frame) frame = requestAnimationFrame(update)
    }

    const geometry = new ResizeObserver(schedule)
    const changes = new MutationObserver(() => { needsScan = true; schedule() })
    geometry.observe(scroller)
    changes.observe(scroller, { childList: true, subtree: true, characterData: true })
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

  const baseLevel = outline.headings.reduce((lowest, { level }) => Math.min(lowest, level), 6)
  function navigation(inSheet: boolean) {
    return (
      <nav aria-label="On this page">
        {outline.headings.length ? (
          <ul>
            {outline.headings.map(({ node, level, title }, index) => (
              <li key={index}>
                <button type="button" style={{ paddingInlineStart: `${0.55 + (level - baseLevel) * 0.8}rem` }}
                  aria-current={outline.current === node ? 'location' : undefined} onClick={() => {
                    if (inSheet) {
                      dialog.current?.close()
                      onSheetClose()
                    }
                    jumpTo(node)
                  }}>{title}</button>
              </li>
            ))}
          </ul>
        ) : <p>No headings yet.</p>}
      </nav>
    )
  }

  return (
    <>
      <aside className="document-outline document-outline-sidebar" hidden={!sidebarOpen}>
        <h2>On this page</h2>
        {navigation(false)}
      </aside>
      <dialog ref={dialog} className="document-outline document-outline-sheet" aria-label="Contents"
        onKeyDown={(event) => { if (event.key === 'Escape') event.stopPropagation() }}
        onCancel={(event) => { event.preventDefault(); onSheetClose() }}>
        <header>
          <h2>On this page</h2>
          <button type="button" autoFocus onClick={onSheetClose}>Close contents</button>
        </header>
        {navigation(true)}
      </dialog>
    </>
  )
}
