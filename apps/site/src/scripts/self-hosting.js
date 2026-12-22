const $ = selector => document.querySelector(selector)
const clamp = (n,min,max) => Math.max(min,Math.min(n,max))
{
  const drawing = $('.infra-art')
  const layers = drawing.querySelectorAll('.tier')
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')

  function reveal() {
    if (reduced.matches) return
    const rect = drawing.getBoundingClientRect()
    const progress = (innerHeight - rect.top) / Math.min(rect.height, innerHeight * .78)
    const phase = (start, length) => clamp((progress-start)/length, 0, 1)
    layers.forEach((layer, index) => {
      layer.style.setProperty('--reveal', phase(.06 + index*.17, .36))
    })
    drawing.style.setProperty('--labels', phase(.66, .31))
  }
  new IntersectionObserver(([entry]) => {
    if (entry.isIntersecting) {
      reveal()
      window.addEventListener('scroll', reveal, {passive:true})
    } else {
      window.removeEventListener('scroll', reveal)
    }
  }, {rootMargin:'100px'}).observe(drawing)
  window.addEventListener('resize', reveal)
  reduced.addEventListener('change', reveal)

  $('#restart').onclick = () => $('#footer-home').click()
}
