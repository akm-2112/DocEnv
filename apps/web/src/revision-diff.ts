import { ChangeSet, simplifyChanges } from '@tiptap/pm/changeset'
import { DOMSerializer, Mark, type Node } from '@tiptap/pm/model'
import { StepMap } from '@tiptap/pm/transform'

// The default encoder ignores marks and attributes, including link targets.
const tokens = {
  encodeCharacter: (code: number, marks: readonly Mark[]) => ({ code, marks }),
  encodeNodeStart: (node: Node) => node,
  encodeNodeEnd: (node: Node) => node,
  compareTokens(a: Node | { code: number; marks: readonly Mark[] }, b: typeof a) {
    if ('code' in a) return 'code' in b && a.code === b.code && Mark.sameSet(a.marks, b.marks)
    return !('code' in b) && a.sameMarkup(b)
  },
}

export function inlineChanges(before: Node, after: Node) {
  const map = new StepMap([0, before.content.size, after.content.size])
  const { changes } = ChangeSet.create(before, undefined, tokens).addSteps(after, [map], null)
  const ranges = simplifyChanges(changes, after)
  // ProseMirror offsets are UTF-16. Never insert a marker inside a grapheme.
  function boundaries(node: Node) {
    const text = node.textBetween(0, node.content.size, '', '\uFFFC')
    const offsets = new Set([text.length])
    for (const part of new Intl.Segmenter().segment(text)) offsets.add(part.index)
    return offsets
  }
  const a = boundaries(before), b = boundaries(after)
  if (ranges.some(r => !a.has(r.fromA) || !a.has(r.toA) || !b.has(r.fromB) || !b.has(r.toB))) {
    return [{ fromA: 0, toA: before.content.size, fromB: 0, toB: after.content.size }]
  }
  return ranges
}

// Align unchanged siblings around inserted/deleted blocks without building an
// unbounded matrix for large documents. Recurse into lists, rows and cells.
export function* pairs(before: Node, after: Node): Generator<[Node | null, Node | null]> {
  let i = 0, j = 0
  while (i < before.childCount || j < after.childCount) {
    const old = before.maybeChild(i), next = after.maybeChild(j)
    if (old && next && !old.eq(next)) {
      for (let n = 1; n <= 32; n++) {
        if (after.maybeChild(j + n)?.eq(old)) {
          while (n-- > 0) yield [null, after.child(j++)]
          break
        }
        if (before.maybeChild(i + n)?.eq(next)) {
          while (n-- > 0) yield [before.child(i++), null]
          break
        }
      }
    }
    yield [before.maybeChild(i++), after.maybeChild(j++)]
  }
}

export function renderDiff(before: Node, after: Node) {
  const serializer = DOMSerializer.fromSchema(after.type.schema)
  function mark(target: HTMLElement, added: boolean) {
    target.classList.add(added ? 'revision-added' : 'revision-removed')
    target.setAttribute('aria-label', added ? 'Added' : 'Removed')
    return target
  }

  function render(parent: HTMLElement | DocumentFragment, left: Node, right: Node) {
    for (const [old, next] of pairs(left, right)) {
      if (old && next && old.eq(next)) {
        parent.append(serializer.serializeNode(next))
      } else if (!old || !next || !old.sameMarkup(next) || old.isLeaf) {
        if (old) parent.append(mark(serializer.serializeNode(old) as HTMLElement, false))
        if (next) parent.append(mark(serializer.serializeNode(next) as HTMLElement, true))
      } else {
        const spec = serializer.nodes[next.type.name](next)
        const { dom, contentDOM } = DOMSerializer.renderSpec(document, spec)
        parent.append(dom)
        const target = (contentDOM ?? dom) as HTMLElement
        if (!next.isTextblock) {
          render(target, old, next)
          continue
        }
        const fragment = (node: Node, start: number, end: number) =>
          serializer.serializeFragment(node.content.cut(start, end))
        let cursor = 0
        for (const { fromA, toA, fromB, toB } of inlineChanges(old, next)) {
          target.append(fragment(next, cursor, fromB))
          if (toA > fromA) {
            const removed = mark(document.createElement('del'), false)
            removed.append(fragment(old, fromA, toA))
            target.append(removed)
          }
          if (toB > fromB) {
            const added = mark(document.createElement('ins'), true)
            added.append(fragment(next, fromB, toB))
            target.append(added)
          }
          cursor = toB
        }
        target.append(fragment(next, cursor, next.content.size))
      }
    }
  }
  const root = document.createDocumentFragment()
  render(root, before, after)
  return root
}
