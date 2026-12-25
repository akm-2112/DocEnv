import type { Editor } from '@tiptap/react'
import { useContext, useRef, useState, type FormEvent } from 'react'
import { acceptedImages, ImageUpload } from './document-images'
import { isDocumentLink, isWebUrl } from './document-markdown'

export type InsertKind = 'link' | 'image'

export function DocumentInsert({ editor, kind, onClose }: { editor: Editor; kind: InsertKind; onClose: () => void }) {
  const filePicker = useRef<HTMLInputElement>(null)
  const upload = useContext(ImageUpload)
  const [editingLink] = useState(() => kind === 'link' && editor.isActive('link'))
  const [useSelection] = useState(() => kind === 'link' && (editingLink || !editor.state.selection.empty))
  const [urlValue, setUrl] = useState<string>(() => editingLink ? editor.getAttributes('link').href ?? '' : '')
  const [labelValue, setLabel] = useState('')
  const [message, setMessage] = useState('')

  function close() {
    onClose()
    editor.commands.focus()
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!editor.isEditable) return
    const entered = urlValue.trim()
    const email = kind === 'link' && /^[^\s@/:?#]+@[^\s@/:?#]+\.[^\s@/:?#]+$/.test(entered)
    const url = email ? 'mailto:' + entered : entered
    const label = labelValue.trim()
    const valid = kind === 'image' ? isWebUrl(url) : isDocumentLink(url)
    if (!valid) {
      setMessage(kind === 'image' ? 'Enter an absolute HTTP or HTTPS image URL.' : 'Enter a web URL, an email address or a relative path.')
      return
    }

    let changed: boolean
    if (kind === 'image') {
      const { $to } = editor.state.selection
      const position = $to.depth ? $to.after(1) : $to.pos
      changed = editor.chain().focus().insertContentAt(position, { type: 'image', attrs: { src: url, alt: label } }).run()
    } else if (useSelection) {
      const chain = editor.chain().focus()
      if (editingLink) chain.extendMarkRange('link')
      changed = chain.setLink({ href: url }).run()
    } else {
      changed = editor.chain().focus().insertContent({ type: 'text', text: label || entered, marks: [{ type: 'link', attrs: { href: url } }] }).run()
    }
    if (changed) close()
    else setMessage('This item couldn’t be inserted at the current selection.')
  }

  return (
    <form className="document-insert-form document-tool-panel" onSubmit={submit} onKeyDown={(event) => {
      if (event.key !== 'Escape') return
      event.stopPropagation()
      close()
    }}>
      {kind === 'image' && <>
        <input ref={filePicker} type="file" hidden accept={acceptedImages.join(',')} onChange={event => {
          const files = event.currentTarget.files
          if (!files?.length) return
          upload(files, labelValue.trim())
          close()
        }} />
        <button type="button" onClick={() => filePicker.current?.click()}>Upload image</button>
      </>}
      <label>{kind === 'image' ? 'Image URL' : 'Link URL'}
        <input autoFocus required inputMode="url" value={urlValue}
          onChange={(event) => setUrl(event.target.value)} />
      </label>
      {(kind === 'image' || !useSelection) && (
        <label>{kind === 'image' ? 'Alternative text' : 'Display text'}
          <input value={labelValue} onChange={(event) => setLabel(event.target.value)} />
        </label>
      )}
      <button type="submit">{editingLink ? 'Update link' : kind === 'link' ? 'Insert link' : 'Insert image'}</button>
      {editingLink && (
        <button type="button" onClick={() => {
          editor.chain().focus().extendMarkRange('link').unsetLink().run()
          close()
        }}>Remove link</button>
      )}
      <button type="button" onClick={close}>Cancel</button>
      {message && <p role="alert">{message}</p>}
    </form>
  )
}
