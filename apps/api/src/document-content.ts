import { prosemirrorJSONToYDoc } from '@tiptap/y-tiptap'
import * as Y from 'yjs'
import { TableKit } from '@tiptap/extension-table'
import { Extension, getSchema } from '@tiptap/core'
import Image from '@tiptap/extension-image'
import StarterKit from '@tiptap/starter-kit'

// Keep these extensions aligned with the web editor.
const sectionIds = Extension.create({
  name: 'sectionIds',
  addGlobalAttributes() {
    return [{ types: ['heading'], attributes: { sectionId: { default: null } } }]
  },
})
export const documentSchema = getSchema([StarterKit, Image, TableKit, sectionIds])
const projectImage = /^\/api\/projects\/[a-f0-9-]{36}\/images\/[a-f0-9-]{36}$/i
const unsupportedCharacters = /[\u0000\uD800-\uDFFF]/u

function isWebUrl(value: unknown, base?: string) {
  if (typeof value !== 'string' || !value.trim()) return false
  try {
    return ['http:', 'https:'].includes(new URL(value, base).protocol)
  } catch {
    return false
  }
}

// Email links open the reader's mail app. Keep other schemes blocked.
function isDocumentLink(value: unknown) {
  return isWebUrl(value, 'https://docenv.invalid') || (typeof value === 'string' && /^mailto:[^\s@]+@[^\s@]+$/i.test(value))
}

export function serializeDocumentContent(input: unknown): string | null {
  try {
    const document = documentSchema.nodeFromJSON(input)
    if (document.type !== documentSchema.topNodeType) return null
    document.check()
    document.descendants((node) => {
      if (node.type.name === 'heading' && ![1, 2, 3, 4, 5, 6].includes(node.attrs.level)) throw new Error('Invalid heading level')
      if (node.text && unsupportedCharacters.test(node.text)) throw new Error('Invalid document text')
      if (node.type.name === 'image' && !isWebUrl(node.attrs.src) && !projectImage.test(node.attrs.src)) throw new Error('Invalid image URL')
      for (const mark of node.marks) {
        if (mark.type.name === 'link' && !isDocumentLink(mark.attrs.href)) {
          throw new Error('Invalid link URL')
        }
      }
      const attrs = { ...node.attrs }
      if (node.type.name === 'tableCell' || node.type.name === 'tableHeader') {
        const { colspan, rowspan, colwidth, align } = attrs
        if (![colspan, rowspan].every(span => Number.isSafeInteger(span) && span > 0 && span <= 1000) ||
            (colwidth !== null && (!Array.isArray(colwidth) || colwidth.length !== colspan ||
              !colwidth.every(width => Number.isSafeInteger(width) && width >= 0))) ||
            (align !== null && !['left', 'center', 'right'].includes(align))) {
          throw new Error('Invalid table cell attributes')
        }
        delete attrs.colwidth
      }
      const attributes = [attrs, ...node.marks.map((mark) => mark.attrs)]
      for (const value of attributes.flatMap((attrs) => Object.values(attrs))) {
        if (value === null || Number.isFinite(value)) continue
        if (typeof value !== 'string' || unsupportedCharacters.test(value)) {
          throw new Error('Invalid document attribute')
        }
      }
    })
    return JSON.stringify(document.toJSON())
  } catch {
    return null
  }
}

export function initialDocumentState(content: unknown) {
  const seeded = prosemirrorJSONToYDoc(documentSchema, content, 'body')
  try {
    return Buffer.from(Y.encodeStateAsUpdate(seeded))
  } finally {
    seeded.destroy()
  }
}
