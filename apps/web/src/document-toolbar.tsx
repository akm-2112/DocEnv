import { type Editor, useEditorState } from '@tiptap/react'
import { useEffect, useRef, useState, type ButtonHTMLAttributes } from 'react'
import { DocumentInsert, type InsertKind } from './document-insert'
import { DocumentMarkdown } from './document-markdown'

const icons = {
  Heading: 'M5 5v14M19 5v14M5 12h14',
  Bold: 'M6 12h8a4 4 0 0 1 0 8H6V4h7a4 4 0 0 1 0 8',
  Italic: 'M11 4h8M5 20h8m2-16L9 20',
  'Bulleted list': 'M9 6h12M9 12h12M9 18h12M3 6h.1M3 12h.1M3 18h.1',
  'Numbered list': 'M10 6h11M10 12h11M10 18h11M3 5l2-1v4m-2 7a2 2 0 1 1 3 1.7L3 20h4',
  Link: 'M10 13a4 4 0 0 0 6 0l4-4a4 4 0 0 0-6-6l-2 2m2 6a4 4 0 0 0-6 0l-4 4a4 4 0 0 0 6 6l2-2',
  Image: 'M3 5h18v14H3zM3 16l5-5 4 4 3-3 6 6M16 9h.1',
  'Code block': 'm8 6-6 6 6 6m8-12 6 6-6 6m-3-15-2 18',
  'Collapse formatting': 'm6 15 6-6 6 6',
  'Expand formatting': 'm6 9 6 6 6-6',
  More: 'M5 12h.1m6.9 0h.1m6.9 0h.1',
}

function ToolButton({ label, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { label: keyof typeof icons }) {
  return (
    <button {...props} type="button" className="document-tool-button" aria-label={label} data-tooltip={label}>
      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor"
        strokeWidth={label === 'More' ? 3 : 1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d={icons[label]} />
      </svg>
    </button>
  )
}

const formats = {
  Heading: { active: (editor: Editor) => editor.isActive('heading', { level: 2 }), run: (editor: Editor) => editor.chain().focus().toggleHeading({ level: 2 }).run() },
  Bold: { active: (editor: Editor) => editor.isActive('bold'), run: (editor: Editor) => editor.chain().focus().toggleBold().run() },
  Italic: { active: (editor: Editor) => editor.isActive('italic'), run: (editor: Editor) => editor.chain().focus().toggleItalic().run() },
  'Bulleted list': { active: (editor: Editor) => editor.isActive('bulletList'), run: (editor: Editor) => editor.chain().focus().toggleBulletList().run() },
  'Numbered list': { active: (editor: Editor) => editor.isActive('orderedList'), run: (editor: Editor) => editor.chain().focus().toggleOrderedList().run() },
  'Code block': { active: (editor: Editor) => editor.isActive('codeBlock'), run: (editor: Editor) => editor.chain().focus().toggleCodeBlock().run() },
}
const textFormats = ['Heading', 'Bold', 'Italic', 'Bulleted list', 'Numbered list'] as const

export function DocumentToolbar({ editor, title, editable }: { editor: Editor; title: string; editable: boolean }) {
  const [collapsed, setCollapsed] = useState(false)
  const [panel, setPanel] = useState<InsertKind | 'more' | null>(null)
  const [tooltip, setTooltip] = useState('')
  const toolbar = useRef<HTMLDivElement>(null)
  const active = useEditorState({ editor, selector: ({ editor }) => ({
    Heading: formats.Heading.active(editor),
    Bold: formats.Bold.active(editor),
    Italic: formats.Italic.active(editor),
    'Bulleted list': formats['Bulleted list'].active(editor),
    'Numbered list': formats['Numbered list'].active(editor),
    'Code block': formats['Code block'].active(editor),
  }) })
  const moreOpen = panel === 'more'
  const showTools = editable && !collapsed

  useEffect(() => {
    if (!panel) return
    function dismiss(event: PointerEvent) {
      if (event.target instanceof Node && !toolbar.current?.contains(event.target)) setPanel(null)
    }
    document.addEventListener('pointerdown', dismiss)
    return () => document.removeEventListener('pointerdown', dismiss)
  }, [panel])

  function closeMore() {
    setPanel(null)
    toolbar.current?.querySelector<HTMLButtonElement>('[aria-label="More"]')?.focus({ preventScroll: true })
  }

  function format(label: keyof typeof formats) {
    return <ToolButton key={label} label={label} aria-pressed={active?.[label] ?? false}
      onClick={() => {
        setPanel(null)
        formats[label].run(editor)
      }} />
  }

  return (
    <div className="document-toolbar" data-compact={!showTools || undefined} ref={toolbar}
      onBlur={(event) => {
        if (moreOpen && event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setPanel(null)
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || !moreOpen) return
        event.stopPropagation()
        closeMore()
      }}>
      <div className="document-tool-row" role="group" aria-label="Document tools"
        onPointerOver={(event) => {
          if (event.pointerType === 'mouse' && event.target instanceof Element) {
            setTooltip(event.target.closest<HTMLButtonElement>('button')?.dataset.tooltip ?? '')
          }
        }}
        onPointerLeave={() => setTooltip('')}
        onFocus={(event) => setTooltip(event.target.matches(':focus-visible') ? event.target.dataset.tooltip ?? '' : '')}
        onBlur={() => setTooltip('')}
        onClick={() => setTooltip('')}>
        {editable && <ToolButton label={collapsed ? 'Expand formatting' : 'Collapse formatting'}
          aria-expanded={!collapsed} onClick={() => {
            setCollapsed(!collapsed)
            setPanel(null)
          }} />}
        {showTools && (
          <div className="document-tool-scroll">
            {textFormats.map(format)}
            <ToolButton label="Link" aria-expanded={panel === 'link'} onClick={() => setPanel(panel === 'link' ? null : 'link')} />
            <ToolButton label="Image" aria-expanded={panel === 'image'} onClick={() => setPanel(panel === 'image' ? null : 'image')} />
            {format('Code block')}
          </div>
        )}
        <ToolButton label="More" aria-expanded={moreOpen} onClick={() => setPanel(moreOpen ? null : 'more')} />
      </div>
      {tooltip && !panel && <span className="document-tooltip" aria-hidden="true">{tooltip}</span>}
      <DocumentMarkdown editor={editor} title={title} canImport={editable} open={moreOpen} onExport={closeMore} />
      {showTools && panel && panel !== 'more' &&
        <DocumentInsert key={panel} editor={editor} kind={panel} onClose={() => setPanel(null)} />}
    </div>
  )
}
