import { read, save } from './reader-settings'

type Position = { id: string; offset: number; scroll: number }

export function setupReadingPosition(reader: HTMLElement) {
  const key = 'docs-position:' + location.pathname
  const bar = reader.querySelector<HTMLElement>('.reading-bar')!
  const article = reader.querySelector<HTMLElement>('article')!
  const elements = [...article.querySelectorAll<HTMLElement>('[id]')]
  let ready = false
  let timer: number

  function snapshot(): Position {
    const top = bar.getBoundingClientRect().bottom
    const current = elements.findLast(el => el.getClientRects().length && el.getBoundingClientRect().top <= top + 40)
    return {
      id: current?.id ?? '',
      offset: current ? current.getBoundingClientRect().top - top : 0,
      scroll: Math.max(0, window.scrollY)
    }
  }
  function persist() {
    clearTimeout(timer)
    if (!ready || reader.classList.contains('resizing') || document.querySelector('dialog[open]')) return
    save(key, JSON.stringify(snapshot()))
  }
  function restore(position: Position) {
    const anchor = document.getElementById(position.id)
    const y = anchor && article.contains(anchor) && anchor.getClientRects().length
      ? scrollY + anchor.getBoundingClientRect().top - bar.getBoundingClientRect().bottom - position.offset
      : position.scroll
    window.scrollTo({top: y, behavior:'instant'})
  }

  // Keep the same passage in view as the side panels change the line breaks.
  let pending: Position | undefined
  reader.addEventListener('before-reader-resize', () => {
    if (ready && scrollY > 0) pending = snapshot()
  })
  reader.addEventListener('reader-resized', () => {
    if (pending) restore(pending)
    pending = undefined
  })

  // Let explicit destinations, browser history and early user input win.
  let interrupted = false
  const interrupt = () => { interrupted = true }
  const events = ['pointerdown','keydown','wheel','touchstart']
  events.forEach(name => window.addEventListener(name,interrupt,{passive:true}))
  window.addEventListener('pageshow', async event => {
    if (event.persisted) return
    await document.fonts.ready
    requestAnimationFrame(() => {
      events.forEach(name => window.removeEventListener(name,interrupt))
      const navigation = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined
      if (!interrupted && !location.hash && !document.documentElement.dataset.searchJump && navigation?.type !== 'back_forward') {
        try {
          const value = JSON.parse(read(key) ?? 'null')
          if (typeof value?.id === 'string' && Number.isFinite(value.offset) && Number.isFinite(value.scroll)) restore(value)
        } catch { /* Ignore a stale preference. */ }
      }
      ready = true
    })
  })
  window.addEventListener('scroll', () => {
    clearTimeout(timer)
    timer = window.setTimeout(persist,300)
  }, {passive:true})
  window.addEventListener('pagehide',persist)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') persist()
  })
}
