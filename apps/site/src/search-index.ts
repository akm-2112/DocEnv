import { parseFragment, serialize, type DefaultTreeAdapterMap } from 'parse5'
import type { guides } from './guides'

export type Entry = {
  kind: 'Document' | 'Heading' | 'Code' | 'Passage'
  href: string
  context: string
  text: string
}

type Node = DefaultTreeAdapterMap['childNode']
function content(node: Node): string {
  if (node.nodeName === '#text' && 'value' in node) return node.value
  return 'childNodes' in node ? node.childNodes.map(content).join('') : ''
}

// Generate the anchor and its index entry together, before Mermaid and code
// controls add extra text. Counters restart at each heading.
export async function indexGuide(guide: typeof guides[number]) {
  const { href, title, group, description } = guide
  const entries: Entry[] = [
    { kind: 'Document', href, context: group, text: title },
    { kind: 'Passage', href: href + '#summary', context: title, text: description }
  ]
  const tree = parseFragment(await guide.page.compiledContent())
  let section = 'intro'
  let context = title
  let number = 0
  function visit(node: Node) {
    if (!('tagName' in node)) return
    const tag = node.tagName
    const heading = /^h[2-6]$/.test(tag)
    if (!heading && !['p','li','pre','tr'].includes(tag)) {
      node.childNodes.forEach(visit)
      return
    }
    const text = content(node).replace(/\s+/g,' ').trim().replace(/^\[!(NOTE|TIP|IMPORTANT|WARNING|DANGER)\] /,'')
    if (!text) return
    const kind = heading ? 'Heading' : tag === 'pre' ? 'Code' : 'Passage'
    const id = node.attrs.find(attr => attr.name === 'id')
    const anchor = id?.value ?? 'match-' + section + '-' + (++number)
    if (!id) node.attrs.push({name:'id',value:anchor})
    entries.push({kind, href: href + '#' + anchor, text, context: heading ? title : context})
    if (heading) {
      section = anchor
      context = title + ' / ' + text
      number = 0
    }
  }
  tree.childNodes.forEach(visit)
  return { entries, html: serialize(tree) }
}
