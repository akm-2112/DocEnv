import { getSchema } from '@tiptap/core'
import StarterKit from '@tiptap/starter-kit'

// Keep these extensions aligned with the web editor.
export const documentSchema = getSchema([StarterKit.configure({ link: false })])
const unsupportedCharacters = /[\u0000\uD800-\uDFFF]/u

export function serializeDocumentContent(input: unknown): string | null {
  try {
    const document = documentSchema.nodeFromJSON(input)
    if (document.type !== documentSchema.topNodeType) return null
    document.check()
    document.descendants((node) => {
      if (node.text && unsupportedCharacters.test(node.text)) throw new Error('Invalid document text')
      for (const value of Object.values(node.attrs)) {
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
