import type { Entry } from '../search-index'
import { rank } from './rank'

const dialog = document.querySelector<HTMLDialogElement>('#docs-search')!
const opener = document.querySelector<HTMLButtonElement>('#open-search')!
const input = dialog.querySelector('input')!
const list = dialog.querySelector<HTMLElement>('#matches')!
const status = dialog.querySelector<HTMLElement>('[role=status]')!
const clear = dialog.querySelector<HTMLButtonElement>('.search-foot button')!
const key = 'docenv-recent-searches'
const quick = ['/docs/', '/docs/developers/', '/docs/ai-agents/']
let index: Entry[] | undefined
let results: Entry[] = []
let selected = 0

if (/Macintosh|iPhone|iPad/.test(navigator.userAgent)) opener.querySelector('kbd')!.textContent = '⌘ K'

function recent(): string[] {
  try {
    const saved = JSON.parse(localStorage.getItem(key) || '[]')
    if (Array.isArray(saved)) return saved.filter(s => typeof s === 'string').slice(0,4)
  } catch { /* Storage is optional. */ }
  return []
}

function remember(href: string) {
  const links = [href,...recent().filter(link => link !== href)].slice(0,4)
  try { localStorage.setItem(key, JSON.stringify(links)) } catch { /* Private mode */ }
}

function choose(i: number) {
  const entry = results[i]
  if (!entry) return
  remember(entry.href)
  dialog.close()
  document.dispatchEvent(new Event('docenv:search-jump'))
  const url = new URL(entry.href,location.origin)
  if (url.pathname !== location.pathname) {
    try { sessionStorage.setItem('docs-jump',url.href) } catch { /* Fragment links still work. */ }
    location.assign(url)
    return
  }
  if (url.hash !== location.hash) history.pushState(null,'',url)
  reveal()
}

function reveal() {
  if (!location.pathname.startsWith('/docs/')) return
  let fragment: string
  try { fragment = decodeURIComponent(location.hash.slice(1)) } catch { return }
  const target = fragment ? document.getElementById(fragment) :
    document.querySelector<HTMLElement>('.reading-page h1')
  if (!target || !target.closest('.reading-page')) return
  const details = target.closest('details')
  if (details) details.open = true
  const block = target.closest<HTMLElement>('.code-block') ?? target
  if (!block.hasAttribute('tabindex')) block.tabIndex = -1
  block.focus({preventScroll:true})
  if (location.hash) block.scrollIntoView({block:'start'})
  else window.scrollTo(0,0)
  block.classList.add('search-hit')
  setTimeout(()=>block.classList.remove('search-hit'),1800)
}

function select(i: number) {
  if (!results.length) return
  selected = (i + results.length) % results.length
  list.querySelector('[aria-selected=true]')?.setAttribute('aria-selected','false')
  const option = document.getElementById('result-' + selected)!
  option.setAttribute('aria-selected','true')
  input.setAttribute('aria-activedescendant',option.id)
  option.scrollIntoView({block:'nearest'})
}

function snippet(entry:Entry,query:string) {
  const text = entry.text
  const pos = text.toLowerCase().indexOf(query.toLowerCase())
  const start = pos > 55 ? pos - 35 : 0
  const end = Math.min(text.length,start+140)
  const label = document.createElement('span')
  label.className = 'match-label'
  if (start) label.append('…')
  if (pos >= 0 && query) {
    const mark = document.createElement('mark')
    mark.textContent = text.slice(pos,pos+query.length)
    label.append(text.slice(start,pos),mark,text.slice(pos+query.length,end))
  } else label.append(text.slice(start,end))
  if (end < text.length) label.append('…')
  return label
}

function render() {
  if (!index) return
  const query = input.value.trim()
  const lookup = (hrefs:string[]) => hrefs.map(href=>index!.find(item=>item.href===href)).filter(entry=>entry!==undefined)
  const saved = query ? [] : lookup(recent())
  results = query ? rank(index,query) : [...saved,...lookup(quick).filter(entry=>!saved.includes(entry))]
  clear.hidden = !saved.length
  list.replaceChildren()
  input.removeAttribute('aria-activedescendant')
  results.forEach((entry,i) => {
    if (!query && (i===0 || i===saved.length)) {
      const heading = document.createElement('div')
      heading.className = 'mono'
      heading.setAttribute('role','presentation')
      heading.textContent = i<saved.length ? 'Recent' : 'Quick start'
      list.append(heading)
    }
    const row = document.createElement('div')
    row.id = 'result-' + i
    row.setAttribute('role','option')
    row.setAttribute('aria-selected','false')
    const info = document.createElement('small')
    info.textContent = entry.kind + ' · ' + entry.context
    const label = document.createElement('div')
    label.append(snippet(entry,query),info)
    const icon = document.createElement('span')
    icon.setAttribute('aria-hidden','true')
    icon.textContent = {Document:'▤',Heading:'#',Code:'›_',Passage:'¶'}[entry.kind]
    row.append(icon,label)
    row.onmousedown = event => event.preventDefault()
    row.onclick = () => choose(i)
    list.append(row)
  })
  list.scrollTop = 0
  status.textContent = !results.length ? 'No matches. Try another term.' :
    query ? results.length + (results.length===1?' result':' results') : 'Docs'
  select(0)
}

async function openSearch() {
  if (document.querySelector('dialog[open]')) return
  input.value = ''
  dialog.showModal()
  input.focus()
  if (!index) {
    status.textContent = 'Loading guides…'
    try {
      const response = await fetch('/docs/topics.json')
      if (!response.ok) throw new Error()
      index = await response.json()
    } catch {
      status.textContent = 'Search unavailable. Close and reopen to retry.'
      return
    }
  }
  render()
}
opener.onclick = openSearch
dialog.querySelector('button')!.onclick = () => dialog.close()
dialog.onclick = event => { if (event.target === dialog) dialog.close() }
clear.onclick = () => {
  try { localStorage.removeItem(key) } catch { /* Storage is optional. */ }
  input.focus()
  render()
}
input.oninput = render
input.onkeydown = event => {
  if (event.isComposing) return
  if (event.key === 'Enter') choose(selected)
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault()
    select(selected + (event.key === 'ArrowDown' ? 1 : -1))
  }
}
document.addEventListener('keydown', event => {
  if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 'k' || event.altKey || event.isComposing) return
  event.preventDefault()
  if (event.repeat) return
  if (dialog.open) dialog.close()
  else openSearch()
})
if (location.pathname.startsWith('/docs/')) {
  let fromSearch = false
  try {
    fromSearch = sessionStorage.getItem('docs-jump') === location.href
    sessionStorage.removeItem('docs-jump')
  } catch { /* Storage is optional. */ }
  if (fromSearch) document.documentElement.dataset.searchJump = 'true'
  if (!fromSearch && !location.hash) remember(location.pathname)
  if (fromSearch || location.hash.startsWith('#match-') || location.hash === '#summary') {
    requestAnimationFrame(reveal)
  }
}
