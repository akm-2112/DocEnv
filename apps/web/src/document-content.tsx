import { ActiveDraft } from './document-draft'
import { TableKit } from '@tiptap/extension-table'
import Collaboration from '@tiptap/extension-collaboration'
import CollaborationCaret from '@tiptap/extension-collaboration-caret'
import Image from '@tiptap/extension-image'
import { Markdown } from '@tiptap/markdown'
import { EditorContent, useEditor } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import { useContext, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { Doc } from 'yjs'
import type { Awareness } from 'y-protocols/awareness'
import type { Participant } from './document-presence'
import { ImageUpload, useImageUpload } from './document-images'
import { downloadMarkdown, isDocumentLink, isImageSource } from './document-markdown'
import { connectDocument, type SaveStatus } from './document-sync'
import { AgentHandoff } from './agent-handoff'
import { SectionIds } from './section-ids'
import { DiagramLinkMarkers, type Diagram } from './document-diagram-links'
import { DocumentDiagrams } from './document-diagrams'

type State = { status: 'loading' | 'unavailable' | 'error' } | { status: 'ready'; document: Doc; awareness: Awareness }
type Props = {
  recoveryHost: HTMLDivElement | null
  onGeneration: (generation: string) => void
  onRestore: (pending: boolean) => void
  onOthers: (others: boolean) => void
  onLive: (doc: Doc | null) => void; url: string; title: string; canEdit: boolean; canEditVisuals: boolean; header: HTMLDivElement | null; diagramHost: HTMLElement | null; diagramsOpen: boolean; openDiagrams: () => void; openLinkedDiagrams: () => boolean; showPassage: () => void; onSessionExpired: () => void; onUnsavedChange: (unsaved: boolean) => void }

const WebImage = Image.extend({
  parseHTML() {
    return [{ tag: 'img[src]', getAttrs: (element) => isImageSource(element.getAttribute('src')) ? null : false }]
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

export default function DocumentContent({ recoveryHost, onGeneration, onRestore, onOthers, onLive, url, title, canEdit, canEditVisuals, header, diagramHost, diagramsOpen, openDiagrams, openLinkedDiagrams, showPassage, onSessionExpired, onUnsavedChange }: Props) {
  const capture = useContext(ActiveDraft)!
  const [state, setState] = useState<State>({ status: 'loading' })
  const [status, setStatus] = useState<SaveStatus>('saved')
  const [drawingDirty, setDrawingDirty] = useState(false)
  const [uploading, setUploading] = useState(false)
  useEffect(() => { onUnsavedChange(uploading || drawingDirty || status !== 'saved') }, [uploading, drawingDirty, status, onUnsavedChange])
  const [attempt, setAttempt] = useState(0)
  const [participants, setParticipants] = useState<Participant[]>([])
  const editAccess = useRef(canEditVisuals)
  useEffect(() => { editAccess.current = canEditVisuals }, [canEditVisuals])

  useEffect(() => {
    const disconnect = connectDocument(url, {
      capture,
      onReady: (document, awareness, generation) => {
        onGeneration(generation)
        setState({ status: 'ready', document, awareness })
      },
      onRestore,
      onParticipants: setParticipants,
      onStatus: setStatus,
      onUnavailable: unsaved => {
        if (unsaved) setStatus('blocked')
        else setState({ status: 'unavailable' })
      },
      onLoadError: () => setState({ status: 'error' }),
      onSessionExpired,
      visualsOnly: !canEdit,
      canWrite: () => editAccess.current,
    })
    return () => {
      disconnect()
      onUnsavedChange(false)
    }
  }, [capture, url, canEdit, attempt, onSessionExpired, onUnsavedChange, onGeneration, onRestore])

  useEffect(() => {
    onOthers(state.status === 'ready' && participants.some(p => p.clientId !== state.awareness.clientID))
  }, [state, participants, onOthers])

  useEffect(() => {
    onLive(state.status === 'ready' ? state.document : null)
    return () => onLive(null)
  }, [state, onLive])

  if (state.status === 'ready') return <ContentEditor recoveryHost={recoveryHost} url={url} document={state.document} awareness={state.awareness}
    participants={participants} header={header} diagramHost={diagramHost} diagramsOpen={diagramsOpen} openDiagrams={openDiagrams} openLinkedDiagrams={openLinkedDiagrams} showPassage={showPassage}
    imageUrl={url.split('/documents/')[0] + '/images'} uploading={uploading} onUploading={setUploading}
    onDrawingDirtyChange={setDrawingDirty} title={title} canEdit={canEdit} canEditVisuals={canEditVisuals} status={status} />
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

function ContentEditor({ recoveryHost, url, imageUrl, uploading, onUploading, document, awareness, participants, header, diagramHost, diagramsOpen, openDiagrams, openLinkedDiagrams, showPassage, onDrawingDirtyChange, title, canEdit, canEditVisuals, status }: {
  url: string
  recoveryHost: HTMLDivElement | null
  imageUrl: string
  uploading: boolean
  onUploading: (busy: boolean) => void
  document: Doc; awareness: Awareness; participants: Participant[]; header: HTMLDivElement | null; diagramHost: HTMLElement | null; diagramsOpen: boolean; openDiagrams: () => void; openLinkedDiagrams: () => boolean; showPassage: () => void; onDrawingDirtyChange: (dirty: boolean) => void; title: string; canEdit: boolean; canEditVisuals: boolean; status: SaveStatus
}) {
  const rejected = status === 'blocked' || status === 'too-large'
  const editable = canEdit && !rejected
  const editor = useEditor({
    extensions: [
      ...documentExtensions(document, !canEdit),
      // History compares visible content, so internal IDs belong only to the live schema.
      SectionIds,
      CollaborationCaret.configure({ provider: { awareness }, render: renderCaret }),
    ],
    editable,
    editorProps: {
      attributes: canEdit
        ? { class: 'rich-document', role: 'textbox', 'aria-label': 'Document content', 'aria-multiline': 'true' }
        : { class: 'rich-document', role: 'article', 'aria-label': 'Document content' },
    },
  })
  const images = useImageUpload(rejected || status === 'local' ? null : editor, imageUrl, onUploading)
  useEffect(() => { editor?.setEditable(editable, false) }, [editor, editable])
  return (
    <>
      {header && createPortal(
        <>
          {participants.length > 0 && (
            <ul className="document-participants" aria-label="In this document" role="list">
              {participants.map(({ clientId, name, color }) => {
                const label = name + (clientId === awareness.clientID ? ' (you)' : '')
                const initials = name.trim().split(/\s+/u).slice(0, 2).map(word => Array.from(word)[0]).join('').toUpperCase()
                return (
                  <li key={clientId}>
                    <span className="document-avatar" tabIndex={0} aria-label={label} role="img"
                      style={{ borderColor: color }}>{initials || '?'}</span>
                    <span className="document-tooltip" aria-hidden="true">{label}</span>
                  </li>
                )
              })}
            </ul>
          )}
          {canEditVisuals && (
            <span className="content-save" role="status">
              {status === 'saved' && (uploading ? 'Uploading image…' : 'Saved')}
              {status === 'local' && 'Local draft'}
              {status === 'saving' && 'Saving…'}
              {status === 'retrying' && 'Retrying…'}
              {rejected && 'Not saved'}
            </span>
          )}
          {editor && <AgentHandoff editor={editor} title={title} url={url.replace(/\/collaboration$/, '')} saved={status === 'saved'} />}
        </>,
        header,
      )}
      {editor && recoveryHost && (rejected || status === 'retrying') && createPortal(
        <div className="restore-notice" role={rejected ? 'alert' : 'status'}>
          <span>
            {status === 'retrying' && 'Connection interrupted. Retrying unsaved changes. Keep this tab open.'}
            {status === 'too-large' && 'Too large to save. Download your writing before leaving. Split it into smaller documents.'}
            {status === 'blocked' && 'Save rejected. Download your writing before leaving.'}
            {' '}Markdown excludes drawings and image files.
          </span>
          <button type="button" onClick={() => downloadMarkdown(editor, title + ' draft', Array.from(document.getMap<Diagram>('diagrams').values()))}>
            Download draft
          </button>
        </div>, recoveryHost,
      )}
      <ImageUpload.Provider value={images.upload}>
        {editor && <DocumentDiagrams local={status === 'local'} editor={editor} title={title} editable={canEditVisuals && !rejected} visualsOnly={!canEdit} document={document}
          uploadImage={images.uploadVisual}
          host={diagramHost} paneOpen={diagramsOpen} openPane={openDiagrams} openLinkedDiagrams={openLinkedDiagrams} showPassage={showPassage} onDrawingDirtyChange={onDrawingDirtyChange} />}
      </ImageUpload.Provider>
      {images.error && <div role="alert" className="document-image-error">
        {images.error} <button type="button" onClick={images.dismiss}>Dismiss</button>
      </div>}
      <EditorContent editor={editor} className="document-content"
        onPasteCapture={event => {
          if (!event.clipboardData.files.length) return
          event.preventDefault()
          event.stopPropagation()
          void images.upload(event.clipboardData.files)
        }}
        onDragOverCapture={event => {
          if (event.dataTransfer.types.includes('Files')) event.preventDefault()
        }}
        onDropCapture={event => {
          if (!event.dataTransfer.files.length) return
          event.preventDefault()
          event.stopPropagation()
          const hit = editor?.view.posAtCoords({ left: event.clientX, top: event.clientY })
          void images.upload(event.dataTransfer.files, '', hit?.pos)
        }} />
    </>
  )
}

export function documentExtensions(document: Doc, readOnly = false) {
  return [
    StarterKit.configure({
      undoRedo: false,
      // A trailing empty paragraph would be an unauthorized change to Git content.
      trailingNode: readOnly ? false : {},
      link: { openOnClick: 'whenNotEditable', isAllowedUri: (url, context) => context.defaultValidate(url) && isDocumentLink(url) },
    }),
    WebImage,
    TableKit.configure({ table: { renderWrapper: true } }),
    DiagramLinkMarkers,
    Markdown.configure({ markedOptions: { gfm: true } }),
    Collaboration.configure({ document, field: 'body' }),
  ]
}
