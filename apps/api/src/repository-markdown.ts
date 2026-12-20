import { basename } from 'node:path'
import { MarkdownManager } from '@tiptap/markdown'
import type { JSONContent } from '@tiptap/core'
import { TableKit } from '@tiptap/extension-table'
import StarterKit from '@tiptap/starter-kit'
import { documentSchema, serializeDocumentContent } from './document-content.js'
import { extractDiagrams, repositoryState } from './repository-diagrams.js'
import { decodeState } from './document-collaboration.js'

// Tiptap's code mark excludes every other mark. Keep navigation for linked filenames.
function normalize(node: JSONContent) {
  if (node.marks?.some(mark => mark.type === 'code')) {
    const keep = node.marks.some(mark => mark.type === 'link') ? 'link' : 'code'
    node.marks = node.marks.filter(mark => mark.type === keep)
  }
  node.content?.forEach(normalize)
}

// A full Markdown replacement has no CRDT identities. Reuse section IDs
// only when a level and heading text identify one node in each version.
function uniqueHeadings(doc: JSONContent) {
  const headings = new Map<string, JSONContent | null>()
  function visit(node: JSONContent) {
    if (node.type === 'heading') {
      const key = node.attrs?.level + '/' + documentSchema.nodeFromJSON(node).textContent
      headings.set(key, headings.has(key) ? null : node)
    }
    node.content?.forEach(visit)
  }
  visit(doc)
  return headings
}

export function repositoryMarkdown(path: string, text: string, previous?: JSONContent, previousState?: Buffer) {
  try {
    if (!text.trim() || /[\u0000\uD800-\uDFFF]/u.test(text)) return
    const parser = new MarkdownManager({ extensions: [StarterKit, TableKit] })
    const lexer = parser.instance
    lexer.walkTokens(lexer.lexer(text), token => {
      if (token.type === 'html' || token.type === 'image' || (token.type === 'list_item' && token.task)) {
        throw new Error('Unsupported Markdown')
      }
    })
    const body = parser.parse(text)
    normalize(body)
    const diagrams = extractDiagrams(body)
    if (!serializeDocumentContent(body)) return
    const heading = body.content?.find(node => node.type === 'heading' && node.attrs?.level === 1)
    const title = (heading && documentSchema.nodeFromJSON(heading).textContent.trim()) || basename(path).replace(/\.md$/i, '') || 'Untitled'
    if (previous) {
      const old = uniqueHeadings(previous)
      for (const [key, node] of uniqueHeadings(body)) {
        const sectionId = old.get(key)?.attrs?.sectionId
        if (node && sectionId) node.attrs = { ...node.attrs, sectionId }
      }
    }
    const parsed = decodeState(repositoryState(body, diagrams, previousState))
    if (parsed) return { ...parsed, title: Array.from(title).slice(0, 120).join('') }
  } catch {
    return
  }
}
