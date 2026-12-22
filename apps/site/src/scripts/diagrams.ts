import { read, save } from './reader-settings'
import { setupViewer } from './diagram-viewer'

export function setupDiagrams() {
  const reader = document.querySelector<HTMLElement>('.reader')!
  const panel = document.querySelector<HTMLElement>('#diagram-panel')!
  const mode = document.querySelector<HTMLButtonElement>('#diagram-mode')!
  const modal = document.querySelector<HTMLDialogElement>('#diagram-modal')!
  const mobile = matchMedia('(max-width:850px)')
  const viewer = setupViewer(panel, modal)
  const action = (name:string) => panel.querySelector<HTMLButtonElement>(`[data-action="${name}"]`)!
  const pin = action('pin')
  const resume = action('resume')
  const jump = action('jump')
  const figures = [...reader.querySelectorAll<HTMLElement>('.diagram-figure')]
  const items = figures.map((figure, index) => {
    const paragraph = figure.previousElementSibling
    const passage = paragraph instanceof HTMLParagraphElement ? paragraph : figure
    const heading = [...reader.querySelectorAll<HTMLElement>('h2,h3,h4')].findLast(
      node => node.compareDocumentPosition(figure) & Node.DOCUMENT_POSITION_FOLLOWING
    )
    const title = heading?.textContent?.replace(/#$/, '').trim() || 'Diagram ' + (index + 1)
    const preview = figure.querySelector<HTMLButtonElement>('.diagram-preview')!
    preview.setAttribute('aria-label', 'Expand ' + title)
    preview.onclick = () => expand(index)
    const marker = document.createElement('button')
    marker.className = 'diagram-marker'
    marker.setAttribute('aria-label', 'Show diagram for ' + title)
    marker.title = 'Show diagram for ' + title
    marker.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M9 3h6v6H9zM2 15h6v6H2zm14 0h6v6h-6zM12 9v3M5 15v-3h14v3"/></svg>'
    marker.onclick = () => select(index, true)
    passage.classList.add('diagram-passage')
    passage.prepend(marker)
    return { passage, title, preview, marker }
  })

  let active = -1
  let paused = false
  const key = () => 'docs-diagrams-' + (mobile.matches ? 'mobile' : 'desktop')
  function preference() {
    return read(key()) ?? (mobile.matches ? 'inline' : 'panel')
  }
  function pause(value:boolean) {
    paused = value
    pin.setAttribute('aria-pressed', String(value))
    pin.title = value ? 'Resume following' : 'Pin diagram'
    resume.hidden = !value
  }
  function select(index:number, manual = false) {
    if (manual) pause(true)
    if (active === index) return
    active = index
    const item = items[index]
    items.forEach(({marker},i) => marker.setAttribute('aria-pressed', String(i === active)))
    jump.textContent = (index + 1) + ' / ' + items.length + ' · ' + item.title
    action('previous').disabled = index === 0
    action('next').disabled = index === items.length - 1
    viewer.show(item.preview, item.title)
    panel.querySelector('.viewport')!.setAttribute('aria-label', item.title + '. Use arrow keys to pan when zoomed.')
  }
  function expand(index:number) {
    select(index)
    viewer.expand()
  }
  function follow() {
    if (paused || panel.hidden || modal.open) return
    const top = mode.getBoundingClientRect().bottom
    const bottom = mobile.matches ? panel.getBoundingClientRect().top : innerHeight
    const line = top + (bottom - top) * .42
    const index = items.findLastIndex(item => item.passage.getBoundingClientRect().top <= line)
    select(Math.max(0,index))
  }
  function setMode() {
    const focused = reader.classList.contains('focused')
    const side = preference() === 'panel' && !focused
    reader.classList.toggle('with-diagrams',side)
    mode.hidden = focused
    mode.querySelector('b')!.textContent = side ? 'Inline' : 'Side panel'
    mode.title = side ? 'Show diagrams inline' : 'Show diagrams in side panel'
    panel.hidden = !side
    if (!side) pause(false)
    follow()
  }
  mode.onclick = () => {
    const anchor = items.findLast(item => item.passage.getBoundingClientRect().top < innerHeight / 2)?.passage
    const top = anchor?.getBoundingClientRect().top
    const next = panel.hidden ? 'panel' : 'inline'
    save(key(), next)
    setMode()
    if (anchor && top !== undefined) window.scrollBy(0, anchor.getBoundingClientRect().top - top)
    follow()
  }
  action('expand').onclick = () => expand(active)
  action('previous').onclick = () => select(active-1,true)
  action('next').onclick = () => select(active+1,true)
  pin.onclick = () => { pause(!paused); follow() }
  resume.onclick = () => { pin.focus(); pause(false); follow() }
  jump.onclick = () => {
    const {passage,marker} = items[active]
    passage.scrollIntoView({block:mobile.matches ? 'start' : 'center'})
    marker.focus({preventScroll:true})
  }
  mobile.addEventListener('change', setMode)
  new MutationObserver(setMode).observe(document.querySelector('#focus-mode')!, {
    attributes:true, attributeFilter:['aria-pressed']
  })
  window.addEventListener('scroll', follow, {passive:true})
  window.addEventListener('resize', follow)
  modal.addEventListener('close', follow)
  // The browser can resolve a fragment before the inline figures move to the panel.
  const target = reader.querySelector<HTMLElement>('.reading-page :target')
  setMode()
  if (target && !panel.hidden) {
    target.scrollIntoView({block:'start'})
    follow()
  }
}
