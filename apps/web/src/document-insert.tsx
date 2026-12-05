import type { Editor } from '@tiptap/react'
import { useState, type FormEvent } from 'react'
import { isDocumentLink, isWebUrl } from './document-markdown'

type Insert = { kind: 'link' | 'image'; url: string; label: string; useSelection: boolean; editingLink: boolean }

export function DocumentInsert({ editor }: { editor: Editor }) {
  const [draft, setDraft] = useState<Insert | null>(null)
  const [message, setMessage] = useState('')

  function open(kind: Insert['kind']) {
    const editingLink = kind === 'link' && editor.isActive('link')
    const href = editingLink ? editor.getAttributes('link').href : null
    setMessage('')
    setDraft({ kind, editingLink, useSelection: kind === 'link' && (editingLink || !editor.state.selection.empty),
      url: typeof href === 'string' ? href : '', label: '' })
  }

  function close() {
    setDraft(null)
    setMessage('')
    editor.commands.focus()
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!draft || !editor.isEditable) return
    const url = draft.url.trim()
    const label = draft.label.trim()
    const valid = draft.kind === 'image' ? isWebUrl(url) : isDocumentLink(url)
    if (!valid) {
      setMessage(draft.kind === 'image' ? 'Enter an absolute HTTP or HTTPS image URL.' : 'Enter a web URL or a relative path.')
      return
    }

    let changed: boolean
    if (draft.kind === 'image') {
      const { $to } = editor.state.selection
      const position = $to.depth ? $to.after(1) : $to.pos
      changed = editor.chain().focus().insertContentAt(position, { type: 'image', attrs: { src: url, alt: label } }).run()
    } else if (draft.useSelection) {
      const chain = editor.chain().focus()
      if (draft.editingLink) chain.extendMarkRange('link')
      changed = chain.setLink({ href: url }).run()
    } else {
      changed = editor.chain().focus().insertContent({ type: 'text', text: label || url, marks: [{ type: 'link', attrs: { href: url } }] }).run()
    }
    if (changed) close()
    else setMessage('This item couldn’t be inserted at the current selection.')
  }

  return (
    <div className="document-insert" role="group" aria-label="Insert into document">
      <button type="button" aria-expanded={draft?.kind === 'link'} onClick={() => open('link')}>Link</button>
      <button type="button" aria-expanded={draft?.kind === 'image'} onClick={() => open('image')}>Image</button>
      {draft && (
        <form key={draft.kind} className="document-insert-form" onSubmit={submit} onKeyDown={(event) => {
          if (event.key !== 'Escape') return
          event.stopPropagation()
          close()
        }}>
          <label>{draft.kind === 'image' ? 'Image URL' : 'Link URL'}
            <input autoFocus required inputMode="url" value={draft.url}
              onChange={(event) => setDraft({ ...draft, url: event.target.value })} />
          </label>
          {(draft.kind === 'image' || !draft.useSelection) && (
            <label>{draft.kind === 'image' ? 'Alternative text' : 'Display text'}
              <input value={draft.label} onChange={(event) => setDraft({ ...draft, label: event.target.value })} />
            </label>
          )}
          <button type="submit">{draft.editingLink ? 'Update link' : draft.kind === 'link' ? 'Insert link' : 'Insert image'}</button>
          {draft.editingLink && (
            <button type="button" onClick={() => {
              editor.chain().focus().extendMarkRange('link').unsetLink().run()
              close()
            }}>Remove link</button>
          )}
          <button type="button" onClick={close}>Cancel</button>
          {message && <p role="alert">{message}</p>}
        </form>
      )}
    </div>
  )
}
