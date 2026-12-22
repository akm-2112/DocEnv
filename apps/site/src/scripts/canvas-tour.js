const $ = selector => document.querySelector(selector)
const clamp = (n,min,max) => Math.max(min,Math.min(n,max))
{
  const tour = $('#canvas-tour')
  const motion = matchMedia('(prefers-reduced-motion: reduce)')
  const sync = $('.sync-demo')
  const step = $('.sync-step')
  const commands = [...sync.querySelectorAll('.command')]
  const results = sync.querySelectorAll('.result')
  let syncStage = -1
  function renderSync(t) {
    commands.forEach((command, i) => {
      const text = command.dataset.command
      const fraction = i ? ease(t,.57,.83) : ease(t,.08,.37)
      const typed = text.slice(0, Math.ceil(fraction*text.length))
      if (command.textContent !== typed) command.textContent = typed
      command.classList.toggle('typing', fraction > 0 && fraction < 1)
      results[i].style.visibility = t >= (i ? .88 : .4) ? 'visible' : 'hidden'
    })
    const current = t >= .88 ? 2 : t >= .4 ? 1 : 0
    if (current === syncStage) return
    syncStage = current
    const published = current === 2
    $('.receipt').classList.toggle('pending', !published)
    ask.hidden = !published
    $('.sync-status').textContent = published ? 'Revision 08 · Same document link' : 'Revision 07 · Original document'
    step.textContent = published ? '↺ Reset demo' : t >= .4 ? 'Sync changes →' : 'Preview changes →'
  }

  const agent = $('.agent-demo')
  const ask = $('.ask-agent')
  const citation = $('.citation')
  const replay = $('.replay')
  const trace = agent.querySelectorAll('.question, li, .answer, .citation')
  function renderAgent(t) {
    if (t === 0 || t === 1) replay.setAttribute('aria-disabled', String(t < 1))
    trace.forEach((item, index) => {
      const start = index * .15
      const amount = ease(t, start, start+.14)
      item.style.opacity = amount
      item.style.translate = '0 ' + (1-amount)*10 + 'px'
      // Keep the transcript available to assistive tech while it animates.
      item.style.pointerEvents = amount < .5 ? 'none' : ''
    })
  }

  // Each example owns its playback. Reading or scrolling away never resets a choice.
  function play(duration, paint) {
    let frame
    return (from, to) => {
      cancelAnimationFrame(frame)
      if (motion.matches || from === to) return paint(to)
      paint(from)
      const start = performance.now()
      function tick(now) {
        const progress = motion.matches ? 1 : clamp((now-start)/duration, 0, 1)
        paint(from + (to-from)*progress)
        if (progress < 1) frame = requestAnimationFrame(tick)
      }
      frame = requestAnimationFrame(tick)
    }
  }
  const playSync = play(1000, renderSync)
  const playAgent = play(3000, renderAgent)
  renderSync(0)
  renderAgent(motion.matches ? 1 : 0)
  citation.onfocus = () => {
    examples.unobserve(agent)
    playAgent(1,1)
  }
  const examples = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (entry.intersectionRatio < .2) continue
      examples.unobserve(entry.target)
      entry.target.classList.add('in-view')
      if (entry.target === agent) playAgent(0,1)
      if (entry.target === sync) playSync(0,.46)
    }
  }, {threshold:.2})
  for (const example of [tour, $('#linked-diagrams'), sync, agent]) {
    examples.observe(example)
  }
  replay.onclick = () => {
    if (replay.getAttribute('aria-disabled') === 'true') return
    examples.unobserve(agent)
    playAgent(0,1)
  }
  step.onclick = () => {
    examples.unobserve(sync)
    if (syncStage === 2) playSync(0,0)
    else if (syncStage === 1) playSync(.46,1)
    else playSync(0,.46)
  }
  citation.onclick = () => {
    examples.unobserve(sync)
    playSync(1,1)
    const field = $('#source-field')
    field.focus({preventScroll:true})
    sync.scrollIntoView({block:'center', behavior: motion.matches ? 'instant' : 'smooth'})
  }

  function ease(progress, from, to) {
    const t = clamp((progress-from)/(to-from), 0, 1)
    return t*t*(3-2*t)
  }

  const links = [...document.querySelectorAll('.feature-index a')]
  const sections = links.map(link => $(link.hash))
  let current
  function trackSection() {
    const threshold = Math.max(innerHeight * .32, 150)
    const active = sections.findLastIndex(section => section.getBoundingClientRect().top <= threshold)
    const index = Math.max(0, active)
    if (index === current) return
    current = index
    links.forEach((link,i) => {
      if (i === index) link.setAttribute('aria-current','location')
      else link.removeAttribute('aria-current')
    })

  }
  // Wait for layout before measuring. Only track scroll inside the showcase.
  new IntersectionObserver(([entry]) => {
    if (entry.isIntersecting) {
      trackSection()
      window.addEventListener('scroll', trackSection, {passive:true})
    } else {
      window.removeEventListener('scroll', trackSection)
    }
  }).observe($('.features'))
  window.addEventListener('resize', trackSection)

  $('#explore').onclick = () => {
    tour.scrollIntoView({behavior:motion.matches ? 'instant' : 'smooth'})
    tour.focus({preventScroll:true})
  }
}
