import { setupDivider } from './reader-settings'

export function setupViewer(panel: HTMLElement, modal: HTMLDialogElement) {
  const viewer = panel.querySelector<HTMLElement>('.viewer')!
  const viewport = viewer.querySelector<HTMLElement>('.viewport')!
  const drawing = viewer.querySelector<HTMLElement>('.drawing')!
  const header = viewer.querySelector<HTMLElement>('.diagram-head')!
  const action = (name:string) => viewer.querySelector<HTMLButtonElement>(`[data-action="${name}"]`)!
  let scale = 1
  let x = 0
  let y = 0
  function paint() {
    const clamp = (offset:number,size:number) => {
      const limit = size * (scale - 1) / 2
      return Math.max(-limit,Math.min(limit,offset))
    }
    x = clamp(x,viewport.clientWidth)
    y = clamp(y,viewport.clientHeight)
    drawing.style.transform = `translate(${x}px,${y}px) scale(${scale})`
    const percentage = Math.round(scale*100) + '%'
    action('reset').textContent = percentage
    action('reset').setAttribute('aria-label', percentage + ' · Fit diagram')
    action('minus').disabled = scale <= 1
    action('plus').disabled = scale >= 4
    viewport.classList.toggle('zoomed',scale>1)
  }
  function reset() { scale = 1; paint() }
  action('reset').onclick = reset
  action('minus').onclick = () => { scale -= .25; paint() }
  action('plus').onclick = () => { scale += .25; paint() }
  viewport.onpointerdown = event => {
    if (scale <= 1) return
    viewport.setPointerCapture(event.pointerId)
    const startX = event.clientX - x
    const startY = event.clientY - y
    viewport.onpointermove = e => {
      x = e.clientX - startX
      y = e.clientY - startY
      paint()
    }
  }
  viewport.onlostpointercapture = () => { viewport.onpointermove = null }
  viewport.onkeydown = e => {
    if (scale <= 1 || !e.key.startsWith('Arrow')) return
    e.preventDefault()
    x += e.key === 'ArrowLeft' ? 32 : e.key === 'ArrowRight' ? -32 : 0
    y += e.key === 'ArrowUp' ? 32 : e.key === 'ArrowDown' ? -32 : 0
    paint()
  }
  action('close').onclick = () => modal.close()
  modal.onclose = () => {
    header.hidden = true
    panel.querySelector('.diagram-foot')!.before(viewer)
    reset()
  }

  const divider = panel.querySelector<HTMLElement>('.splitter')!
  setupDivider(panel.parentElement!, divider, 'right')
  new ResizeObserver(paint).observe(viewport)
  return {
    show(preview:HTMLElement,title:string) {
      header.querySelector('strong')!.textContent = title
      drawing.replaceChildren(...[...preview.children].map(image => image.cloneNode(true)))
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
        drawing.animate([{opacity:.25},{opacity:1}],{duration:230})
      }
      reset()
    },
    expand() {
      header.hidden = false
      modal.append(viewer)
      modal.showModal()
      reset()
    }
  }
}
