import { Extension } from '@tiptap/core'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import type { Editor } from '@tiptap/react'
import { absolutePositionToRelativePosition, relativePositionToAbsolutePosition, ySyncPluginKey } from '@tiptap/y-tiptap'
import { decodeRelativePosition, encodeRelativePosition, type Doc } from 'yjs'

export type MermaidDiagram = { title: string; source: string; sourceOrder?: number }
export type DrawingDiagram = { type: 'excalidraw'; title: string; scene: string }
export type Diagram = MermaidDiagram | DrawingDiagram | { type: 'image'; title: string; src: string }
export type DiagramRange = { from: string; to: string }
export type DiagramLink = (DiagramRange | { needsRelinking: true; original?: string; suggestions?: DiagramRange[] }) & { diagramId: string }
export type ResolvedLink = { id: string; diagramId: string; from: number; to: number }

export const diagramDecorations = new PluginKey<DecorationSet>('diagramLinks')

export const DiagramLinkMarkers = Extension.create({
  name: 'diagramLinkMarkers',
  addProseMirrorPlugins() {
    return [new Plugin({
      key: diagramDecorations,
      state: {
        init: () => DecorationSet.empty,
        apply: (transaction, previous) =>
          transaction.getMeta(diagramDecorations) ?? previous.map(transaction.mapping, transaction.doc),
      },
      props: { decorations: state => diagramDecorations.getState(state) },
    })]
  },
})

export function resolveDiagramRange(editor: Editor, document: Doc, range: DiagramRange) {
  const mapping = ySyncPluginKey.getState(editor.state)?.binding?.mapping
  if (!mapping) return null
  const resolve = (encoded: string) => {
    try {
      const relative = decodeRelativePosition(Uint8Array.from(atob(encoded), character => character.charCodeAt(0)))
      return relativePositionToAbsolutePosition(document, document.getXmlFragment('body'), relative, mapping)
    } catch {
      return null
    }
  }
  const from = resolve(range.from)
  const to = resolve(range.to)
  if (from === null || to === null || from >= to || to > editor.state.doc.content.size) return null
  return { from, to }
}

export function selectedDiagramRange(editor: Editor, document: Doc): DiagramRange | null {
  const { selection } = editor.state
  const { $from, $to } = selection
  if ($from.parent.type.name !== 'paragraph' || !$from.sameParent($to)) return null
  const from = selection.empty ? $from.start() : selection.from
  const to = selection.empty ? $to.end() : selection.to
  if (from === to || !editor.state.doc.textBetween(from, to).trim()) return null
  const sync = ySyncPluginKey.getState(editor.state)
  if (!sync?.binding) return null
  const fragment = document.getXmlFragment('body')
  const encode = (position: number) => btoa(String.fromCharCode(
    ...encodeRelativePosition(absolutePositionToRelativePosition(position, fragment, sync.binding.mapping)),
  ))
  return { from: encode(from), to: encode(to) }
}

export function readDiagramLinks(editor: Editor, document: Doc, diagrams: Map<string, Diagram>) {
  return [...document.getMap<DiagramLink>('diagramLinks')].flatMap(([id, link]) => {
    const range = 'from' in link && diagrams.has(link.diagramId) && resolveDiagramRange(editor, document, link)
    return range ? [{ id, diagramId: link.diagramId, ...range }] : []
  }).sort((first, second) => first.from - second.from || first.to - second.to)
}

export function showDiagramLinks(editor: Editor, links: ResolvedLink[], diagrams: Map<string, Diagram>, focused: string | null, open: (id: string, linkId: string) => void) {
  const markers = links.flatMap(({ id, diagramId, from, to }) => {
    const label = `Open diagram: ${diagrams.get(diagramId)?.title}`
    return [
      Decoration.inline(from, to, { class: focused === diagramId ? 'document-diagram-passage diagram-related' : 'document-diagram-passage', 'data-diagram-id': diagramId, 'data-link-id': id }),
      Decoration.widget(to, () => {
        const button = window.document.createElement('button')
        button.type = 'button'
        button.className = 'document-diagram-marker'
        button.setAttribute('aria-label', label)
        button.title = label
        button.textContent = '◇'
        button.dataset.linkId = id
        button.onclick = () => open(diagramId, id)
        return button
      }, { side: -1, key: `${id}/${diagramId}/${label}`, stopEvent: () => true }),
    ]
  })
  const decorations = DecorationSet.create(editor.state.doc, markers)
  editor.view.dispatch(editor.state.tr.setMeta(diagramDecorations, decorations).setMeta('addToHistory', false))
}
