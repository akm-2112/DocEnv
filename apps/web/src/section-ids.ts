import { Extension } from '@tiptap/core'
import { Plugin } from '@tiptap/pm/state'
import { ySyncPluginKey } from '@tiptap/y-tiptap'

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export const SectionIds = Extension.create({
  name: 'sectionIds',
  addGlobalAttributes() {
    return [{
      types: ['heading'],
      attributes: {
        sectionId: {
          default: null,
          keepOnSplit: false,
          parseHTML: element => element.getAttribute('data-section-id'),
          renderHTML: attrs => attrs.sectionId ? { 'data-section-id': attrs.sectionId } : {},
        },
      },
    }]
  },
  addProseMirrorPlugins() {
    return [new Plugin({
      appendTransaction(transactions, previous, state) {
        // Remote changes, undo and historical previews already have an owner.
        if (!transactions.some(tr => tr.docChanged && !tr.getMeta(ySyncPluginKey))) return null
        const tr = state.tr
        const { $from, $to } = previous.selection
        const cursor = state.selection.$from
        // Cutting a whole section leaves an empty heading in ProseMirror.
        // Release its ID so the pasted heading can keep it.
        if (transactions.some(t => t.getMeta('uiEvent') === 'cut') &&
            $from.parent.type.name === 'heading' && !$from.parentOffset && !$from.sameParent($to) &&
            cursor.parent.type.name === 'heading' && !cursor.parent.content.size &&
            cursor.parent.attrs.sectionId === $from.parent.attrs.sectionId) {
          tr.setNodeMarkup(cursor.before(), state.schema.nodes.paragraph)
        }

        const seen = new Map<string, number>()
        const duplicates = new Set<string>()
        tr.doc.descendants((node, pos) => {
          if (node.type.name !== 'heading') return
          const id = node.attrs.sectionId
          if (!uuid.test(id)) tr.setNodeAttribute(pos, 'sectionId', crypto.randomUUID())
          else if (seen.has(id)) duplicates.add(id)
          else seen.set(id, pos)
        })
        if (duplicates.size) {
          // Map the original through the paste. A copy can precede its source.
          previous.doc.descendants((node, pos) => {
            const id = node.attrs.sectionId
            if (!duplicates.has(id)) return
            const mapped = transactions.reduce((at, step) => step.mapping.map(at), pos)
            if (tr.doc.nodeAt(mapped)?.attrs.sectionId === id) seen.set(id, mapped)
          })
          tr.doc.descendants((node, pos) => {
            const id = node.attrs.sectionId
            if (duplicates.has(id) && seen.get(id) !== pos) tr.setNodeAttribute(pos, 'sectionId', crypto.randomUUID())
          })
        }
        return tr.docChanged ? tr : null
      },
    })]
  },
})
