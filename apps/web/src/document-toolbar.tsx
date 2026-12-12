import { yUndoPluginKey } from '@tiptap/y-tiptap'
import { type Editor, useEditorState } from '@tiptap/react'
import { useEffect, useLayoutEffect, useRef, useState, type ButtonHTMLAttributes } from 'react'
import { diagramLinkIcon } from './canvas-action'
import type { Diagram } from './document-diagram-links'
import { DocumentInsert, type InsertKind } from './document-insert'
import { DocumentMarkdown } from './document-markdown'

const icons = {
  Undo: 'M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3',
  Redo: 'm15 14 5-5-5-5m5 5H10a6 6 0 0 0 0 12h3',
  Heading: 'M5 5v14M19 5v14M5 12h14',
  Paragraph: 'M15 4v16m4-16v16m-4-16h6M15 4h-4a5 5 0 0 0 0 10h4',
  Bold: 'M6 12h8a4 4 0 0 1 0 8H6V4h7a4 4 0 0 1 0 8',
  Italic: 'M11 4h8M5 20h8m2-16L9 20',
  'Bulleted list': 'M9 6h12M9 12h12M9 18h12M3 6h.1M3 12h.1M3 18h.1',
  'Numbered list': 'M10 6h11M10 12h11M10 18h11M3 5l2-1v4m-2 7a2 2 0 1 1 3 1.7L3 20h4',
  'Link diagram': diagramLinkIcon,
  Link: 'M10 13a4 4 0 0 0 6 0l4-4a4 4 0 0 0-6-6l-2 2m2 6a4 4 0 0 0-6 0l-4 4a4 4 0 0 0 6 6l2-2',
  Image: 'M3 5h18v14H3zM3 16l5-5 4 4 3-3 6 6M16 9h.1',
  'Inline code': 'm8 7-5 5 5 5m8-10 5 5-5 5',
  'Block quote': 'M10 7H4v6h6c0 3-1 4-3 5M20 7h-6v6h6c0 3-1 4-3 5',
  'Code block': 'm8 6-6 6 6 6m8-12 6 6-6 6m-3-15-2 18',
  'Collapse formatting': 'M9 6l6 6-6 6',
  'Expand formatting': 'M15 6l-6 6 6 6',
  Draw: 'm15 4 5 5M4 20l5-1 12-12-5-5L4 14l-1 6Z',
  Diagram: 'M3 3h7v5H3zM14 16h7v5h-7zM6.5 8v10.5H14',
  Table: 'M3 4h18v16H3zM3 9h18M3 14h18M12 4v16',
  'Add row': 'M3 4h18v10H3zM3 9h18m12 9v4m-2-2h4',
  'Remove row': 'M3 4h18v10H3zM3 9h18m12 6h4',
  'Add column': 'M3 4h12v16H3zM9 4v16m9-8h4m-2-2v4',
  'Remove column': 'M3 4h12v16H3zM9 4v16m9-8h4',
  More: 'M5 12h.1m6.9 0h.1m6.9 0h.1',
}

function ToolIcon({ label }: { label: keyof typeof icons }) {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth={label === 'More' ? 3 : 1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={icons[label]} />
    </svg>
  )
}

type Icon = keyof typeof icons
type Dropdown = 'Heading' | 'Text style' | 'Lists'
type Panel = Dropdown | InsertKind | 'more'
const headingLevels = [1, 2, 3, 4, 5, 6] as const

function ToolButton({ icon, label = icon, dropdown = false, className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement> & {
  icon: Icon
  label?: string
  dropdown?: boolean
}) {
  return (
    <button {...props} type="button" className={`document-tool-button ${className}`} aria-label={label} data-tooltip={label}>
      <ToolIcon label={icon} />
      {dropdown && (
        <svg width="10" height="10" viewBox="0 0 12 12" fill="none" stroke="currentColor"
          strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="m2.5 4.5 3.5 3 3.5-3" />
        </svg>
      )}
    </button>
  )
}

function ToolOption({ label, icon, active, onClick }: {
  label: string
  icon: Icon
  active?: boolean
  onClick: () => void
}) {
  return (
    <button type="button" aria-pressed={active} onClick={onClick}>
      <ToolIcon label={icon} />
      {label}
    </button>
  )
}

const tableActions = {
  'Add row below': { icon: 'Add row', command: 'addRowAfter' },
  'Add column to the right': { icon: 'Add column', command: 'addColumnAfter' },
  'Remove row': { icon: 'Remove row', command: 'deleteRow' },
  'Remove column': { icon: 'Remove column', command: 'deleteColumn' },
} as const

const formats = {
  Bold: { type: 'bold', run: (editor: Editor) => editor.chain().focus().toggleBold().run() },
  Italic: { type: 'italic', run: (editor: Editor) => editor.chain().focus().toggleItalic().run() },
  'Bulleted list': { type: 'bulletList', run: (editor: Editor) => editor.chain().focus().toggleBulletList().run() },
  'Numbered list': { type: 'orderedList', run: (editor: Editor) => editor.chain().focus().toggleOrderedList().run() },
  'Inline code': { type: 'code', run: (editor: Editor) => editor.chain().focus().toggleCode().run() },
  'Block quote': { type: 'blockquote', run: (editor: Editor) => editor.chain().focus().toggleBlockquote().run() },
  'Code block': { type: 'codeBlock', run: (editor: Editor) => editor.chain().focus().toggleCodeBlock().run() },
}
type Format = keyof typeof formats
const textStyles = ['Bold', 'Italic'] as const
const listStyles = ['Bulleted list', 'Numbered list'] as const

function isDropdown(panel: Panel | null): panel is Dropdown {
  return panel === 'Heading' || panel === 'Text style' || panel === 'Lists'
}

export function DocumentToolbar({ editor, title, editable, onAddDiagram, onDrawDiagram, onLinkDiagram, diagramSources, onImportDiagrams }: {
  editor: Editor
  title: string
  editable: boolean
  onAddDiagram: () => void
  onDrawDiagram: () => void
  onLinkDiagram: () => void
  diagramSources: Diagram[]
  onImportDiagrams: (sources: string[]) => void
}) {
  const [collapsed, setCollapsed] = useState(false)
  const [panel, setPanel] = useState<Panel | null>(null)
  const [dropdownOffset, setDropdownOffset] = useState(0)
  const dropdownPanel = useRef<HTMLDivElement>(null)
  const dropdownTrigger = useRef<HTMLButtonElement>(null)
  const [tooltip, setTooltip] = useState('')
  const [history, setHistory] = useState({ undo: false, redo: false })
  const toolbar = useRef<HTMLDivElement>(null)
  const active = useEditorState({ editor, selector: ({ editor }) => ({
    heading: headingLevels.find(level => editor.isActive('heading', { level })),
    inTable: editor.isActive('table'),
    paragraph: editor.isActive('paragraph'),
    formats: Object.fromEntries(Object.entries(formats).map(([label, { type }]) => [label, editor.isActive(type)])),
  }) })
  const moreOpen = panel === 'more'
  const showTools = editable && !collapsed
  const dropdownOpen = showTools && isDropdown(panel) ? panel : null

  useEffect(() => {
    const manager = yUndoPluginKey.getState(editor.state)?.undoManager
    if (!manager) return

    const updateHistory = () => {
      setHistory({ undo: manager.canUndo(), redo: manager.canRedo() })
    }

    // Observe the local Yjs stacks after capture, even if the editor transaction has already fired.
    const events = ['stack-item-added', 'stack-item-popped', 'stack-cleared'] as const
    for (const event of events) manager.on(event, updateHistory)
    updateHistory()
    return () => {
      for (const event of events) manager.off(event, updateHistory)
    }
  }, [editor])

  useEffect(() => {
    if (!panel) return
    function dismiss(event: PointerEvent) {
      if (event.target instanceof Node && !toolbar.current?.contains(event.target)) setPanel(null)
    }
    document.addEventListener('pointerdown', dismiss)
    return () => document.removeEventListener('pointerdown', dismiss)
  }, [panel])

  useLayoutEffect(() => {
    if (dropdownOpen) dropdownPanel.current?.querySelector<HTMLButtonElement>('button')?.focus({ preventScroll: true })
  }, [dropdownOpen])

  function closeMore() {
    setPanel(null)
    toolbar.current?.querySelector<HTMLButtonElement>('[aria-label="More"]')?.focus({ preventScroll: true })
  }

  function runFormat(label: Format) {
    setPanel(null)
    formats[label].run(editor)
  }

  function formatOption(label: Format) {
    return <ToolOption key={label} label={label} icon={label} active={active?.formats[label] ?? false}
      onClick={() => runFormat(label)} />
  }

  const extraTools = [
    ...(['Inline code', 'Block quote'] as const).map(icon => ({
      icon, label: icon, active: active?.formats[icon] ?? false, onClick: () => runFormat(icon),
    })),
    { icon: 'Diagram', label: 'Add diagram', active: undefined, onClick: () => { setPanel(null); onAddDiagram() } },
    { icon: 'Draw', label: 'Draw diagram', active: undefined, onClick: () => { setPanel(null); onDrawDiagram() } },
  ] as const

  function dropdown(label: Dropdown, icon: Icon, selected: boolean) {
    return <ToolButton label={label} icon={icon} dropdown className="document-dropdown-trigger"
      aria-expanded={panel === label} data-active={selected || undefined} onClick={(event) => {
        if (panel === label) {
          setPanel(null)
          return
        }
        const element = toolbar.current
        if (!element) return
        const bounds = element.getBoundingClientRect()
        const offset = event.currentTarget.getBoundingClientRect().left - bounds.left
        if (bounds.width) setDropdownOffset(offset * element.offsetWidth / bounds.width)
        dropdownTrigger.current = event.currentTarget
        setPanel(label)
      }} />
  }

  return (
    <div className="document-toolbar" data-compact={!showTools || undefined} ref={toolbar}
      onBlur={(event) => {
        if ((moreOpen || dropdownOpen) && event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setPanel(null)
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || (!moreOpen && !dropdownOpen)) return
        event.stopPropagation()
        if (moreOpen) closeMore()
        else {
          setPanel(null)
          dropdownTrigger.current?.focus({ preventScroll: true })
        }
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
        {editable && <ToolButton icon={collapsed ? 'Expand formatting' : 'Collapse formatting'}
          aria-expanded={!collapsed} onClick={() => {
            setCollapsed(!collapsed)
            setPanel(null)
          }} />}
        {showTools && (
          <div className="document-tool-scroll">
            <ToolButton icon="Undo" disabled={!history.undo} onClick={() => editor.chain().focus().undo().run()} />
            <ToolButton icon="Redo" disabled={!history.redo} onClick={() => editor.chain().focus().redo().run()} />
            {dropdown('Heading', 'Heading', active?.heading !== undefined)}
            {dropdown('Text style', 'Bold', textStyles.some(label => active?.formats[label]))}
            {dropdown('Lists', 'Bulleted list', listStyles.some(label => active?.formats[label]))}
            <ToolButton icon="Link" aria-expanded={panel === 'link'} onClick={() => setPanel(panel === 'link' ? null : 'link')} />
            <ToolButton icon="Image" className="document-wide-tool" aria-expanded={panel === 'image'} onClick={() => setPanel(panel === 'image' ? null : 'image')} />
            <ToolButton icon="Code block" className="document-wide-tool" aria-pressed={active?.formats['Code block'] ?? false}
              onClick={() => runFormat('Code block')} />
            {extraTools.map(({ icon, label, active, onClick }) => (
              <ToolButton key={label} className="document-extra-tool" icon={icon} label={label}
                aria-pressed={active} onClick={onClick} />
            ))}
          </div>
        )}
        <ToolButton icon="More" aria-expanded={moreOpen} onClick={() => setPanel(moreOpen ? null : 'more')} />
      </div>
      {tooltip && !panel && <span className="document-tooltip" aria-hidden="true">{tooltip}</span>}
      {dropdownOpen && (
        <div ref={dropdownPanel} className="document-format-panel document-tool-options document-tool-panel"
          role="group" aria-label={dropdownOpen === 'Heading' ? 'Heading levels' : dropdownOpen}
          style={{ left: `clamp(0px, ${dropdownOffset}px, max(0px, 100% - 12rem))` }}>
          {dropdownOpen === 'Heading' ? (
            <>
              <ToolOption label="Paragraph" icon="Paragraph" active={active?.paragraph && active.heading === undefined}
                onClick={() => {
                  setPanel(null)
                  editor.chain().focus().setParagraph().run()
                }} />
              {headingLevels.map(level => (
                <ToolOption key={level} label={`Heading ${level}`} icon="Heading" active={active?.heading === level}
                  onClick={() => {
                    setPanel(null)
                    editor.chain().focus().setHeading({ level }).run()
                  }} />
              ))}
            </>
          ) : (dropdownOpen === 'Text style' ? textStyles : listStyles).map(formatOption)}
        </div>
      )}
      <div className="document-more document-tool-options document-tool-panel" role="group" aria-label="More document tools" hidden={!moreOpen}>
        {editable && (
          <div role="group" aria-label="Formatting">
            <div className="document-more-extra">
              {extraTools.map(tool => <ToolOption key={tool.label} {...tool} />)}
            </div>
            {active?.inTable ? (
              <div className="document-table-options" role="group" aria-label="Table actions">
                {Object.entries(tableActions).map(([label, { icon, command }]) => (
                  <ToolOption key={label} label={label} icon={icon} onClick={() => {
                    setPanel(null)
                    editor.chain().focus()[command]().run()
                  }} />
                ))}
              </div>
            ) : (
              <ToolOption label="Insert table" icon="Table" onClick={() => {
                setPanel(null)
                editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()
              }} />
            )}
            <ToolOption label="Link diagram" icon="Link diagram" onClick={() => { setPanel(null); onLinkDiagram() }} />
            <div className="document-more-format">
              <ToolOption label="Image" icon="Image" onClick={() => setPanel('image')} />
              {formatOption('Code block')}
            </div>
          </div>
        )}
        <DocumentMarkdown editor={editor} title={title} canImport={editable} diagramSources={diagramSources}
          onImportDiagrams={(sources) => { setPanel(null); onImportDiagrams(sources) }} onExport={closeMore} />
      </div>
      {editable && (panel === 'link' || panel === 'image') &&
        <DocumentInsert key={panel} editor={editor} kind={panel} onClose={() => setPanel(null)} />}
    </div>
  )
}
