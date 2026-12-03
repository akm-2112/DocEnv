import Collaboration from '@tiptap/extension-collaboration'
import { EditorContent, useEditor, useEditorState } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import { useEffect, useRef, useState } from 'react'
import type { Doc } from 'yjs'
import { connectDocument, type SaveStatus } from './document-sync'

type State = { status: 'loading' | 'unavailable' | 'error' } | { status: 'ready'; document: Doc }
type Props = { url: string; canEdit: boolean; onSessionExpired: () => void; onUnsavedChange: (unsaved: boolean) => void }

export default function DocumentContent({ url, canEdit, onSessionExpired, onUnsavedChange }: Props) {
  const [state, setState] = useState<State>({ status: 'loading' })
  const [status, setStatus] = useState<SaveStatus>('saved')
  const [attempt, setAttempt] = useState(0)
  const editAccess = useRef(canEdit)
  useEffect(() => { editAccess.current = canEdit }, [canEdit])

  useEffect(() => {
    const disconnect = connectDocument(url, {
      onReady: (document) => setState({ status: 'ready', document }),
      onStatus: (next) => {
        onUnsavedChange(next !== 'saved')
        setStatus(next)
      },
      onUnavailable: () => setState({ status: 'unavailable' }),
      onLoadError: () => setState({ status: 'error' }),
      onSessionExpired,
      canWrite: () => editAccess.current,
    })
    return () => {
      disconnect()
      onUnsavedChange(false)
    }
  }, [url, attempt, onSessionExpired, onUnsavedChange])

  if (state.status === 'ready') return <ContentEditor document={state.document} canEdit={canEdit} status={status} />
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

function ContentEditor({ document, canEdit, status }: { document: Doc; canEdit: boolean; status: SaveStatus }) {
  const editable = canEdit && status !== 'blocked'
  const editor = useEditor({
    extensions: [
      StarterKit.configure({ link: false, undoRedo: false }),
      Collaboration.configure({ document, field: 'body' }),
    ],
    editable,
    editorProps: {
      attributes: canEdit
        ? { class: 'rich-document', role: 'textbox', 'aria-label': 'Document content', 'aria-multiline': 'true' }
        : { class: 'rich-document', role: 'article', 'aria-label': 'Document content' },
    },
  })
  useEffect(() => { editor?.setEditable(editable, false) }, [editor, editable])
  const formatting = useEditorState({ editor, selector: ({ editor }) => editor && ({
    heading: editor.isActive('heading', { level: 2 }),
    bold: editor.isActive('bold'),
    italic: editor.isActive('italic'),
    bullets: editor.isActive('bulletList'),
    numbered: editor.isActive('orderedList'),
    codeBlock: editor.isActive('codeBlock'),
  }) })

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
      {editable && (
        <div className="format-controls" role="group" aria-label="Formatting">
          {controls.map(({ label, active, run }) => (
            <button key={label} type="button" aria-pressed={active} onClick={run}>{label}</button>
          ))}
        </div>
      )}
      <EditorContent editor={editor} />
      {canEdit && (
        <p className="content-save" role={status === 'blocked' ? 'alert' : 'status'}>
          {status === 'saved' && 'Saved'}
          {status === 'saving' && 'Saving…'}
          {status === 'retrying' && 'Connection interrupted. Retrying unsaved changes…'}
          {status === 'blocked' && 'Changes could not be saved. Copy your changes before leaving.'}
        </p>
      )}
    </div>
  )
}
