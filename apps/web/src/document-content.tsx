import { EditorContent, useEditor, useEditorState, type JSONContent } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import { useEffect, useState } from 'react'

// Keep these extensions aligned with API validation.
const extensions = [StarterKit.configure({ link: false })]
type Content = { content: JSONContent; version: number }
type ContentState = { status: 'loading' | 'unavailable' | 'error' } | { status: 'ready'; data: Content }
type Props = { url: string; canEdit: boolean; onSessionExpired: () => void }

export default function DocumentContent({ url, canEdit, onSessionExpired }: Props) {
  const [state, setState] = useState<ContentState>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const request = new AbortController()

    async function load() {
      try {
        const response = await fetch(url, { signal: request.signal })
        if (request.signal.aborted) return
        if (response.status === 401) {
          onSessionExpired()
          return
        }
        if (response.status === 404) {
          setState({ status: 'unavailable' })
          return
        }
        if (!response.ok) throw new Error('Document request failed')

        const data: Content = await response.json()
        if (!request.signal.aborted) setState({ status: 'ready', data })
      } catch {
        if (!request.signal.aborted) setState({ status: 'error' })
      }
    }

    void load()
    return () => request.abort()
  }, [url, attempt, onSessionExpired])

  if (state.status === 'ready') {
    return <ContentEditor url={url} initial={state.data} canEdit={canEdit} onSessionExpired={onSessionExpired} />
  }
  if (state.status === 'error') {
    return (
      <div>
        <p role="alert">Couldn’t load the document content.</p>
        <button type="button" onClick={() => {
          setState({ status: 'loading' })
          setAttempt((current) => current + 1)
        }}>Try again</button>
      </div>
    )
  }
  if (state.status === 'unavailable') return <p role="alert">This document is unavailable.</p>
  return <p role="status">Loading document…</p>
}

function ContentEditor({ url, initial, canEdit, onSessionExpired }: Props & { initial: Content }) {
  const [version, setVersion] = useState(initial.version)
  const [dirty, setDirty] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const editor = useEditor({
    extensions,
    content: initial.content,
    editable: canEdit,
    editorProps: {
      attributes: canEdit
        ? { class: 'rich-document', role: 'textbox', 'aria-label': 'Document content', 'aria-multiline': 'true' }
        : { class: 'rich-document', role: 'article', 'aria-label': 'Document content' },
    },
    onUpdate: () => setDirty(true),
  })
  const formatting = useEditorState({ editor, selector: ({ editor }) => editor && ({
    heading: editor.isActive('heading', { level: 2 }),
    bold: editor.isActive('bold'),
    italic: editor.isActive('italic'),
    bullets: editor.isActive('bulletList'),
    numbered: editor.isActive('orderedList'),
    codeBlock: editor.isActive('codeBlock'),
  }) })

  async function saveContent() {
    if (!editor || !dirty || saving) return

    const snapshot = editor.state.doc
    setSaving(true)
    setError('')
    try {
      const response = await fetch(url, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: snapshot.toJSON(), version }),
      })
      if (response.status === 401) {
        onSessionExpired()
        return
      }
      if (response.status === 403) {
        setError('Edit access is required.')
        return
      }
      if (response.status === 409) {
        setError('Someone saved a newer version. Copy your changes before reopening the document.')
        return
      }
      if (!response.ok) throw new Error('Document save failed')

      const result: { version: number } = await response.json()
      setVersion(result.version)
      setDirty(editor.state.doc !== snapshot)
    } catch {
      setError('Couldn’t save the document content. Try again.')
    } finally {
      setSaving(false)
    }
  }

  const controls = editor && formatting ? [
    { label: 'Heading', active: formatting.heading, run: () => editor.chain().focus().toggleHeading({ level: 2 }).run() },
    { label: 'Bold', active: formatting.bold, run: () => editor.chain().focus().toggleBold().run() },
    { label: 'Italic', active: formatting.italic, run: () => editor.chain().focus().toggleItalic().run() },
    { label: 'Bulleted list', active: formatting.bullets, run: () => editor.chain().focus().toggleBulletList().run() },
    { label: 'Numbered list', active: formatting.numbered, run: () => editor.chain().focus().toggleOrderedList().run() },
    { label: 'Code block', active: formatting.codeBlock, run: () => editor.chain().focus().toggleCodeBlock().run() },
  ] : []

  return (
    <div className="document-content">
      {canEdit && (
        <div className="format-controls" role="group" aria-label="Formatting">
          {controls.map(({ label, active, run }) => (
            <button key={label} type="button" aria-pressed={active} onClick={run}>{label}</button>
          ))}
        </div>
      )}
      <EditorContent editor={editor} />
      {canEdit && (
        <div className="content-save">
          <button type="button" disabled={!dirty || saving} onClick={saveContent}>Save content</button>
          <span role="status">{saving ? 'Saving…' : dirty ? 'Unsaved changes' : 'Saved'}</span>
        </div>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  )
}
