import type { Editor } from '@tiptap/react'
import { useRef, useState } from 'react'
import type { Diagram } from './document-diagram-links'

const maxFileSize = 256 * 1024
const linkBase = 'https://docenv.invalid'

export function isWebUrl(value: unknown, base?: string) {
  if (typeof value !== 'string' || !value.trim()) return false
  try {
    return ['http:', 'https:'].includes(new URL(value, base).protocol)
  } catch {
    return false
  }
}

export function isImageSource(value: unknown) {
  return isWebUrl(value) || (typeof value === 'string' && /^\/api\/projects\/[a-f0-9-]{36}\/images\/[a-f0-9-]{36}$/i.test(value))
}

export function isDocumentLink(value: unknown) {
  return isWebUrl(value, linkBase) || (typeof value === 'string' && /^mailto:[^\s@]+@[^\s@]+$/i.test(value))
}

function importMarkdown(editor: Editor, source: string, diagramCount: number) {
  const markdown = editor.markdown
  if (!markdown) throw new Error('The Markdown editor is unavailable.')
  if (!source.trim()) throw new Error('The Markdown file is empty.')
  if (/[\u0000\uD800-\uDFFF]/u.test(source)) throw new Error('The Markdown file contains unsupported characters.')

  const lexer = markdown.instance
  lexer.walkTokens(lexer.lexer(source), (token) => {
    if (token.type === 'html' && !/^(?:<\/?u\s*>|<br\s*\/?>)$/i.test(token.raw.trim())) {
      throw new Error('Remove embedded HTML before importing this file.')
    }
    if (token.type === 'list_item' && token.task) {
      throw new Error('Markdown task lists aren’t supported yet.')
    }
    if (token.type === 'link' && !isDocumentLink(token.href)) {
      throw new Error('Use a web URL, an email address or a relative path for Markdown links.')
    }
    if (token.type === 'image' && !isImageSource(token.href)) {
      throw new Error('Use an uploaded project image or an absolute HTTP or HTTPS URL for Markdown images.')
    }
  })

  const content = markdown.parse(source)
  if (!content.content?.length) throw new Error('There’s no document content to import.')
  const body = []
  const diagrams: string[] = []
  for (const node of content.content) {
    if (node.type === 'codeBlock' && node.attrs?.language?.toLowerCase() === 'mermaid') {
      const diagram = node.content?.map(child => child.text ?? '').join('') ?? ''
      if (!diagram.trim() || diagram.length > 16_000) {
        throw new Error('Each Mermaid block needs 1–16,000 characters.')
      }
      diagrams.push(diagram)
    } else {
      body.push(node)
    }
  }
  if (diagramCount + diagrams.length > 50) throw new Error('A document can contain up to 50 diagrams.')
  if (body.length) {
    const parsed = editor.schema.nodeFromJSON({ ...content, content: body })
    parsed.check()

    // Append to the current shared body so importing cannot replace teammates’ existing work.
    const inserted = editor.isEmpty
      ? editor.commands.setContent(parsed)
      : editor.commands.insertContentAt(editor.state.doc.content.size, parsed.content)
    if (!inserted) throw new Error('Couldn’t insert the Markdown into this document.')
  }
  return diagrams
}

export function downloadMarkdown(editor: Editor, title: string, diagramSources: Diagram[]) {
  const filename = title.trim().replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-') || 'Untitled'
  const diagrams = diagramSources.filter(diagram => 'source' in diagram).map(({ title, source }) => {
    const fence = String.fromCharCode(96).repeat(Math.max(3, ...Array.from(source.matchAll(/`+/g), match => match[0].length + 1)))
    return [`### ${title.replace(/[\r\n]+/g, ' ')}`, `${fence}mermaid`, source, fence].join('\n')
  })
  const markdown = [editor.getMarkdown().trimEnd(), ...(diagrams.length ? ['## Diagrams', ...diagrams] : [])]
    .filter(Boolean).join('\n\n')
  const blob = new Blob([markdown ? markdown + '\n' : ''], { type: 'text/markdown;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename + '.md'
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1_000)
}


export function DocumentMarkdown({ editor, title, canImport, diagramSources, onImportDiagrams, onExport }: {
  editor: Editor; title: string; canImport: boolean; diagramSources: Diagram[];
  onImportDiagrams: (sources: string[]) => void; onExport: () => void
}) {
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  async function readFile(file: File) {
    setError('')
    setMessage('')
    setBusy(true)
    try {
      if (file.size > maxFileSize) throw new Error('Choose a Markdown file smaller than 256 KB.')
      const source = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer())
      if (editor.isDestroyed || !editor.isEditable) return
      const diagrams = importMarkdown(editor, source, diagramSources.length)
      if (diagrams.length) onImportDiagrams(diagrams)
      setMessage(diagrams.length ? 'Markdown imported. Mermaid diagrams are in the Diagrams pane.' : 'Markdown appended to the document.')
    } catch (cause) {
      const message = cause instanceof TypeError ? 'Choose a UTF-8 Markdown file.' : (cause as Error).message
      setError(message || 'Couldn’t import the Markdown file.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="markdown-transfer" role="group" aria-label="Markdown">
      {canImport && (
        <>
          <button type="button" disabled={busy} onClick={() => input.current?.click()}>Import Markdown</button>
          <input ref={input} type="file" accept=".md,.markdown,text/markdown" hidden onChange={(event) => {
            const file = event.currentTarget.files?.[0]
            event.currentTarget.value = ''
            if (file) void readFile(file)
          }} />
        </>
      )}
      <button type="button" onClick={() => {
        downloadMarkdown(editor, title, diagramSources)
        onExport()
      }}>Export Markdown</button>
      {error && <p role="alert">{error}</p>}
      {message && <p role="status">{message}</p>}
    </div>
  )
}
