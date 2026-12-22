import { read, save, setupDivider } from './reader-settings'
import { setupReadingPosition } from './reading-position'

const reader = document.querySelector<HTMLElement>('.reader')!
const sidebar = reader.querySelector<HTMLElement>('#topics')!
const toggle = reader.querySelector<HTMLButtonElement>('#show-topics')!
const focusButton = reader.querySelector<HTMLButtonElement>('#focus-mode')!
const mobile = matchMedia('(max-width:850px)')
const topics = [...sidebar.querySelectorAll<HTMLElement>('.topic')]

// Preserve bookmarks from the original continuous guide.
if (location.pathname.replace(/\/$/, '') === '/docs' && location.hash) {
  const old = topics.find(topic => topic.dataset.slug === location.hash.slice(1))
  if (old) location.replace(old.querySelector('a')!.href)
}

function setCollapsed(collapsed: boolean) {
  reader.classList.toggle('collapsed', collapsed)
  toggle.setAttribute('aria-expanded', String(!collapsed))
  reader.querySelector('article')!.inert = mobile.matches && !collapsed
}
let collapsed = read('docs-nav-hidden') === 'true'
let focused = read('docs-focus') === 'true'

function layout() {
  const active = focused && !mobile.matches
  reader.classList.toggle('focused', active)
  focusButton.setAttribute('aria-pressed', String(active))
  focusButton.title = active ? 'Exit focus mode' : 'Focus mode'
  setCollapsed(mobile.matches || active || collapsed)
}
function changeLayout() {
  const article = reader.querySelector('article')!
  const before = article.getBoundingClientRect().left
  reader.dispatchEvent(new Event('before-reader-resize'))
  layout()
  requestAnimationFrame(() => {
    reader.dispatchEvent(new Event('reader-resized'))
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const shift = before - article.getBoundingClientRect().left
    if (shift) article.animate([{translate:Math.sign(shift)*Math.min(32,Math.abs(shift))+'px 0'}, {translate:'0 0'}],
      {duration:280, easing:'ease-out'})
  })
}
setupDivider(reader,sidebar.querySelector<HTMLElement>('.nav-divider')!, 'left')
layout()
reader.classList.add('ready')
mobile.addEventListener('change', layout)
function toggleFocus() {
  focused = !focused
  save('docs-focus',String(focused))
  changeLayout()
}
focusButton.onclick = toggleFocus
toggle.onclick = () => {
  if (mobile.matches) {
    setCollapsed(!reader.classList.contains('collapsed'))
    return
  }
  collapsed = !collapsed
  save('docs-nav-hidden',String(collapsed))
  changeLayout()
}
function dismiss() {
  if (mobile.matches && !reader.classList.contains('collapsed')) {
    setCollapsed(true)
    toggle.focus({ preventScroll: true })
  }
}
reader.querySelector('.drawer-shade')!.addEventListener('click', dismiss)
sidebar.addEventListener('click', event => {
  if ((event.target as Element).closest('a')) dismiss()
})
document.addEventListener('keydown', event => {
  if (document.querySelector('dialog[open]')) return
  if (event.key !== 'Escape') return
  if (reader.classList.contains('focused')) toggleFocus()
  else dismiss()
})

document.addEventListener('docenv:search-jump', dismiss)

const outline = [...sidebar.querySelectorAll<HTMLAnchorElement>('.outline a')].map(link => {
  const heading = document.getElementById(decodeURIComponent(link.hash.slice(1)))!
  const anchor = document.createElement('a')
  anchor.className = 'anchor'
  anchor.href = link.hash
  anchor.textContent = '#'
  anchor.setAttribute('aria-label', 'Link to ' + link.textContent)
  heading.append(anchor)
  return {link,heading}
})
let current: HTMLAnchorElement | undefined
function trackHeading() {
  const threshold = toggle.getBoundingClientRect().bottom + 38
  const end = window.scrollY + innerHeight >= document.documentElement.scrollHeight - 2
  const target = outline.find(item => item.link.hash === location.hash &&
    item.heading.getBoundingClientRect().top >= threshold - 40)
  const active = (end ? target ?? outline.at(-1) : outline.findLast(item =>
    item.heading.getBoundingClientRect().top <= threshold
  ) ?? outline[0])?.link
  if (active === current) return
  current?.removeAttribute('aria-current')
  current = active
  current?.setAttribute('aria-current', 'location')
}
outline.forEach(({link,heading}) => {
  link.addEventListener('click', event => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return
    event.preventDefault()
    dismiss()
    if (location.hash !== link.hash) history.pushState(null,'',link.hash)
    heading.tabIndex = -1
    heading.focus({preventScroll:true})
    heading.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'})
    trackHeading()
  })
})
setupReadingPosition(reader)
reader.addEventListener('reader-resized',trackHeading)
window.addEventListener('hashchange', trackHeading)
window.addEventListener('resize', trackHeading)
window.addEventListener('scroll', trackHeading, {passive:true})
trackHeading()
