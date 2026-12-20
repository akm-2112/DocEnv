import { createContext, useEffect, useRef, useState } from 'react'
import type { Editor } from '@tiptap/react'
import type { Transaction } from '@tiptap/pm/state'

export const acceptedImages = ['image/png', 'image/jpeg', 'image/webp']
export const ImageUpload = createContext<(files: FileList, alt?: string, position?: number) => void>(() => {})

export function useImageUpload(editor: Editor | null, url: string, onBusy: (busy: boolean) => void) {
  const [error, setError] = useState('')
  const pending = useRef(new Set<AbortController>())

  useEffect(() => {
    const uploads = pending.current
    return () => {
      for (const controller of uploads) controller.abort()
      uploads.clear()
      onBusy(false)
    }
  }, [editor, onBusy])

  type AddVisual = (src: string, title: string) => void
  async function upload(files: FileList, alt = '', position?: number, addVisual?: AddVisual) {
    if (!editor || (!addVisual && !editor.isEditable) || !files.length) return
    const images = Array.from(files)
    if (images.some(file => !acceptedImages.includes(file.type) || file.size > 8 * 1024 * 1024)) {
      setError('Choose PNG, JPEG or WebP images up to 8 MiB each.')
      return
    }
    const controller = new AbortController()
    pending.current.add(controller)
    onBusy(true)
    setError('')

    // Map the insertion point through edits made by anyone while the request is in flight.
    const point = editor.state.doc.resolve(position ?? editor.state.selection.to)
    let at = point.depth ? point.after(1) : point.pos
    function track({ transaction }: { transaction: Transaction }) {
      at = transaction.mapping.map(at)
    }
    editor.on('transaction', track)
    try {
      for (const file of images) {
        const response = await fetch(url, { method: 'POST', body: file, signal: controller.signal })
        if (!response.ok) {
          setError(response.status === 400 || response.status === 413
            ? 'Choose a valid still image up to 8 MiB and 25 megapixels.'
            : 'Couldn’t upload the image. Check your connection and edit access, then try again.')
          return
        }
        const { src } = await response.json()
        if (controller.signal.aborted || editor.isDestroyed) return
        if (addVisual) {
          addVisual(src, Array.from(file.name).slice(0, 120).join('') || 'Image')
          continue
        }
        if (!editor.isEditable) return
        const inserted = editor.commands.insertContentAt(at, { type: 'image', attrs: { src, alt } }, { updateSelection: false })
        if (!inserted) {
          setError('Couldn’t insert the image. Select another paragraph and try again.')
          return
        }
      }
    } catch {
      if (!controller.signal.aborted) setError('Image upload failed. Check your connection and try again.')
    } finally {
      editor.off('transaction', track)
      pending.current.delete(controller)
      if (!controller.signal.aborted && !pending.current.size) onBusy(false)
    }
  }

  return { upload, uploadVisual: (files: FileList, add: AddVisual) => upload(files, '', undefined, add), error, dismiss: () => setError('') }
}
