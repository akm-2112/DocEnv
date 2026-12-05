import Collaboration from '@tiptap/extension-collaboration'
import CollaborationCaret from '@tiptap/extension-collaboration-caret'
import Image from '@tiptap/extension-image'
import { Markdown } from '@tiptap/markdown'
import { EditorContent, useEditor, useEditorState } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import { useEffect, useRef, useState } from 'react'
import type { Doc } from 'yjs'
import type { Awareness } from 'y-protocols/awareness'
import { DocumentInsert } from './document-insert'
import type { Participant } from './document-presence'
import { DocumentMarkdown, isDocumentLink, isWebUrl } from './document-markdown'
import { connectDocument, type SaveStatus } from './document-sync'

type State = { status: 'loading' | 'unavailable' | 'error' } | { status: 'ready'; document: Doc; awareness: Awareness }
type Props = { url: string; title: string; canEdit: boolean; onSessionExpired: () => void; onUnsavedChange: (unsaved: boolean) => void }

const WebImage = Image.extend({
  parseHTML() {
    return [{ tag: 'img[src]', getAttrs: (element) => isWebUrl(element.getAttribute('src')) ? null : false }]
  },
  addInputRules() { return [] },
}).configure({ HTMLAttributes: { loading: 'lazy', referrerpolicy: 'no-referrer' } })

function renderCaret(user: Record<string, unknown>) {
  const caret = document.createElement('span')
  caret.className = 'collaboration-carets__caret'
  caret.setAttribute('aria-hidden', 'true')
  const label = document.createElement('span')
  label.className = 'collaboration-carets__label'
  label.textContent = typeof user.name === 'string' ? user.name : ''
  if (typeof user.color === 'string' && /^#[0-9a-f]{6}$/i.test(user.color)) {
    caret.style.borderColor = user.color
    label.style.backgroundColor = user.color
  }
  caret.append(label)
  return caret
}

export default function DocumentContent({ url, title, canEdit, onSessionExpired, onUnsavedChange }: Props) {
  const [state, setState] = useState<State>({ status: 'loading' })
  const [status, setStatus] = useState<SaveStatus>('saved')
  const [attempt, setAttempt] = useState(0)
  const [participants, setParticipants] = useState<Participant[]>([])
  const editAccess = useRef(canEdit)
  useEffect(() => { editAccess.current = canEdit }, [canEdit])

  useEffect(() => {
    const disconnect = connectDocument(url, {
      onReady: (document, awareness) => setState({ status: 'ready', document, awareness }),
      onParticipants: setParticipants,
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

  if (state.status === 'ready') return <ContentEditor document={state.document} awareness={state.awareness}
    participants={participants} title={title} canEdit={canEdit} status={status} />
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

function ContentEditor({ document, awareness, participants, title, canEdit, status }: {
  document: Doc; awareness: Awareness; participants: Participant[]; title: string; canEdit: boolean; status: SaveStatus
}) {
  const editable = canEdit && status !== 'blocked'
  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        undoRedo: false,
        link: { openOnClick: 'whenNotEditable', isAllowedUri: (url, context) => context.defaultValidate(url) && isDocumentLink(url) },
      }),
      WebImage,
      Markdown.configure({ markedOptions: { gfm: true } }),
      Collaboration.configure({ document, field: 'body' }),
      CollaborationCaret.configure({ provider: { awareness }, render: renderCaret }),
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
      {participants.length > 0 && (
        <ul className="document-participants" aria-label="In this document" role="list">
          {participants.map(({ clientId, name, color }) => (
            <li key={clientId}><span style={{ backgroundColor: color }} aria-hidden="true" />
              {name}{clientId === awareness.clientID ? ' (you)' : ''}</li>
          ))}
        </ul>
      )}
      {editable && (
        <div className="format-controls" role="group" aria-label="Formatting">
          {controls.map(({ label, active, run }) => (
            <button key={label} type="button" aria-pressed={active} onClick={run}>{label}</button>
          ))}
        </div>
      )}
      {editor && editable && <DocumentInsert editor={editor} />}
      {editor && <DocumentMarkdown editor={editor} title={title} canImport={editable} />}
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
