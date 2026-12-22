// Storage can be unavailable in private browsing. Keep changes for this page.
const settings = new Map<string,string>()
export function read(key: string) {
  if (settings.has(key)) return settings.get(key)
  try { return localStorage.getItem(key) } catch { return null }
}
export function save(key: string, value: string) {
  settings.set(key,value)
  try { localStorage.setItem(key,value) } catch { /* In-memory preference only. */ }
}

export function setupDivider(reader: HTMLElement, divider: HTMLElement, side: 'left' | 'right') {
  const left = side === 'left'
  const key = left ? 'docs-nav-width' : 'docs-panel-width'
  const property = left ? '--sidebar' : '--diagram-width'
  const min = left ? 212 : 275
  const saved = Number(read(key))
  let preferred = Number.isFinite(saved) && saved >= min ? saved : 0
  let width = 0
  let max = min

  function apply() {
    const viewport = document.documentElement.clientWidth
    // Reserve space for the article even with both panels at maximum width.
    const available = viewport - 352
    max = Math.max(min, Math.floor(left ? Math.min(410, available * .45) :
      Math.min(viewport * .48, available * .55)))
    const initial = left ? Math.min(326, Math.max(250, viewport * .21)) : viewport * .3
    width = Math.round(Math.min(max, Math.max(min, preferred || initial)))
    reader.style.setProperty(property, width + 'px')
    divider.setAttribute('aria-valuemin',String(min))
    divider.setAttribute('aria-valuemax',String(max))
    divider.setAttribute('aria-valuenow',String(width))
    divider.setAttribute('aria-valuetext',width + ' pixels')
  }
  function resize(value: number) {
    preferred = Math.min(max, Math.max(min,value))
    apply()
  }
  function commit() {
    save(key,String(preferred))
    reader.dispatchEvent(new Event('reader-resized'))
  }
  divider.onpointerdown = event => {
    if (event.button !== 0 || !event.isPrimary) return
    reader.dispatchEvent(new Event('before-reader-resize'))
    divider.setPointerCapture(event.pointerId)
    reader.classList.add('resizing')
    const start = width
    divider.onpointermove = move => {
      if (move.pointerId === event.pointerId) resize(start + (move.clientX - event.clientX) * (left ? 1 : -1))
    }
  }
  divider.onlostpointercapture = () => {
    divider.onpointermove = null
    reader.classList.remove('resizing')
    commit()
  }
  divider.ondblclick = () => {
    reader.dispatchEvent(new Event('before-reader-resize'))
    preferred = 0
    apply()
    commit()
  }
  divider.onkeydown = event => {
    if (!['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) return
    event.preventDefault()
    reader.dispatchEvent(new Event('before-reader-resize'))
    const grow = (event.key === 'ArrowRight') === left
    resize(event.key === 'Home' ? min : event.key === 'End' ? max : width + (grow ? 24 : -24))
    commit()
  }
  window.addEventListener('resize', apply)
  apply()
}
