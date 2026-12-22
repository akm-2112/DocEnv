const $ = selector => document.querySelector(selector)
const nodes = [...document.querySelectorAll('.node')]
const messages = document.querySelectorAll('.messages span')
let hoveredNode = null
function updateMessage() {
  const active = hoveredNode ?? document.querySelector('.node:focus-visible')
  const id = active ? active.id + '-message' : ''
  for (const message of messages) {
    message.setAttribute('aria-hidden', String(message.id !== id))
  }
}

const panel = $('dialog')
const scenes = [
  ['One link for checkout', 'A backend developer shares the checkout contract. The frontend team can return to this document as the API changes.', 'POST /checkout\n{ "cartId": "c17" }\n\n201 Created\n{ "orderId": "o42" }'],
  ['See the payment flow', 'A teammate connects a diagram to the paragraph that explains when an order is created. Open the diagram beside the guide while you read.', 'Cart → Payment → Order\n          ↓\n       Retry if declined'],
  ['Give an agent context', 'An agent with project read access can use DocEnv’s MCP tools to find the relevant section of the checkout guide.', 'You   Which field identifies the order?\n\nAgent   The 201 response includes orderId.'],
  ['Keep the same URL', 'Add a receipt URL to the example in Git. Preview the change and publish it to the existing document with a new revision.', '$ docenv sync --dry-run\n  update   docs/checkout.md\n\n$ docenv sync'],
]
function show(index) {
  $('#picker').hidden = true
  $('#example').hidden = false
  const [title, copy, example] = scenes[index]
  $('#number').textContent = index < 4 ? 'SAMPLE PROJECT  /  0' + (index + 1) + ' OF 04' : 'DOCENV  /  0.1'
  $('#title').textContent = title
  $('#copy').textContent = copy
  $('#example').textContent = example
  $('#next').textContent = index < 3 ? 'Next  →' : 'Close'
  $('#next').onclick = () => index < 3 ? show(index+1) : panel.close()
  if (!panel.open) panel.showModal()
  else {
    panel.scrollTop = 0
    $('#title').focus({preventScroll:true})
  }
}
$('#tour').onclick = () => show(0)
$('#close').onclick = () => panel.close()
panel.onclick = event => {
  // Keyboard activation has no pointer coordinates and must stay inside the dialog.
  if (event.target !== panel || !event.detail) return
  const r = panel.getBoundingClientRect()
  if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) panel.close()
}
const map = $('#map')
const routes = $('#routes')
let zoom = 100
const resetLayout = $('#layout')
const intro = $('.intro')
const clamp = (n,min,max) => Math.max(min, Math.min(n,max))
let drag = null

// Keep the same SVG elements for the whole gesture so the dash animation
// continues uninterrupted as the endpoints move.
routes.innerHTML = nodes.map(() =>
  '<g><path/><circle r="3"/><circle r="3"/></g>'
).join('')

function draw() {
  const bounds = map.getBoundingClientRect()
  const center = intro.getBoundingClientRect()
  const cx = bounds.width / 2, cy = bounds.height / 2
  const rects = nodes.map(node => node.getBoundingClientRect())
  rects.forEach((rect,i) => {
    const nx = rect.left + rect.width/2 - bounds.left
    const ny = rect.top + rect.height/2 - bounds.top
    const sx = Math.sign(nx-cx), sy = Math.sign(ny-cy)
    const horizontal = Math.abs(nx-cx) >= (center.width+rect.width)/2
    let x, y, end, stop, path
    if (horizontal) {
      x = nx - sx * rect.width/2
      y = ny - 12
      end = cx + sx * Math.min(Math.abs(x-cx)-5, center.width/2+15)
      stop = cy + clamp((ny-cy)*.75,-center.height*.42,center.height*.42)
      path = 'H'+(x+end)/2+' V'+stop+' H'+end
    } else {
      x = nx
      y = ny - sy * rect.height/2
      stop = cy + sy * Math.min(Math.abs(y-cy)-5,center.height/2+12)
      end = cx + clamp((nx-cx)*.62,-center.width*.36,center.width*.36)
      path = 'V'+(y+stop)/2+' H'+end+' V'+stop
    }
    const [line,outer,inner] = routes.children[i].children
    line.setAttribute('d','M'+x+' '+y+' '+path)
    outer.setAttribute('cx',x)
    outer.setAttribute('cy',y)
    inner.setAttribute('cx',end)
    inner.setAttribute('cy',stop)
  })
}

// Reserve enough space for 110% zoom so zooming in after a move
// cannot push a drawing out of bounds or over the headline.
function move(node, x, y) {
  const frame = map.getBoundingClientRect()
  const rect = node.getBoundingClientRect()
  const maxScale = matchMedia('(max-width:850px)').matches ? 1 : 1.1
  const halfW = node.offsetWidth * maxScale / 2
  const halfH = node.offsetHeight * maxScale / 2
  const left = clamp(x + rect.width/2, halfW+6, frame.width-halfW-6)
  const top = clamp(y + rect.height/2, halfH+6, frame.height-halfH-6)
  for (const other of [intro,...nodes]) {
    if (other === node) continue
    const dx = Math.abs(left - other.offsetLeft)
    const dy = Math.abs(top - other.offsetTop)
    if (dx < halfW + other.offsetWidth*maxScale/2 + 6 &&
        dy < halfH + other.offsetHeight*maxScale/2 + 6) return
  }
  node.style.left = left + 'px'
  node.style.top = top + 'px'
  resetLayout.hidden = false
  draw()
}

function finishDrag(cancel) {
  if (!drag) return
  const {node,id,left,top} = drag
  drag = null
  if (node.hasPointerCapture(id)) node.releasePointerCapture(id)
  node.classList.remove('moving')
  if (cancel) {
    node.style.left = left
    node.style.top = top
    resetLayout.hidden = !nodes.some(n => n.style.left)
    draw()
  }
}

function restoreLayout() {
  finishDrag(true)
  for (const node of nodes) {
    node.style.left = ''
    node.style.top = ''
  }
  resetLayout.hidden = true
  draw()
}
resetLayout.onclick = restoreLayout

nodes.forEach((node,i) => {
  let moved = false
  node.title = 'Drag or use arrow keys to move. Select to explore.'
  node.onpointerdown = event => {
    if (drag || !event.isPrimary || event.button !== 0) return
    const rect = node.getBoundingClientRect()
    const frame = map.getBoundingClientRect()
    moved = false
    drag = {node,id:event.pointerId,x:event.clientX,y:event.clientY,
      originX:rect.left-frame.left,originY:rect.top-frame.top,
      left:node.style.left,top:node.style.top}
    node.setPointerCapture(event.pointerId)
  }
  node.addEventListener('pointermove', event => {
    if (event.pointerId !== drag?.id || drag.node !== node) return
    const dx = event.clientX-drag.x, dy = event.clientY-drag.y
    if (!moved && Math.hypot(dx,dy) < 6) return
    moved = true
    node.classList.add('moving')
    routes.children[i].classList.add('active')
    move(node,drag.originX+dx,drag.originY+dy)
  })
  node.onpointerup = e => { if (e.pointerId === drag?.id) finishDrag(false) }
  node.onlostpointercapture = node.onpointercancel = e => {
    if (e.pointerId === drag?.id) finishDrag(true)
  }
  node.onpointerenter = event => {
    if (event.pointerType === 'touch') return
    hoveredNode = node
    updateMessage()
  }
  node.onpointerleave = () => {
    if (hoveredNode === node) hoveredNode = null
    updateMessage()
  }
  node.onfocus = node.onblur = updateMessage
  node.onclick = e => { if (moved && e.detail !== 0) e.preventDefault() }
  node.onkeydown = e => {
    const direction = {ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key]
    if (!direction || drag) return
    e.preventDefault()
    const r = node.getBoundingClientRect(), frame = map.getBoundingClientRect()
    const step = e.shiftKey ? 24 : 8
    move(node,r.left-frame.left+step*direction[0],r.top-frame.top+step*direction[1])
  }
  for (const name of ['mouseenter','mouseleave','focus','blur','lostpointercapture']) {
    node.addEventListener(name, () => routes.children[i].classList.toggle('active',
      node.matches(':hover,:focus-visible') || drag?.node === node))
  }
})
window.addEventListener('keydown', e => { if (e.key === 'Escape') finishDrag(true) })
window.addEventListener('blur', () => finishDrag(true))

new ResizeObserver(draw).observe(intro)
let opening = true
new ResizeObserver(() => {
  restoreLayout()
  if (opening && !location.hash && !matchMedia('(prefers-reduced-motion: reduce)').matches) drawBlueprint()
  opening = false
}).observe(map)
nodes.forEach((node,i) => {
  const option = document.createElement('button')
  option.append(node.querySelector('span').cloneNode(true))
  option.onclick = () => show(i)
  $('#picker').append(option)
})
function showOverview() {
  $('#number').textContent = 'SAMPLE PROJECT  /  CHECKOUT'
  $('#title').textContent = 'Project overview'
  $('#copy').textContent = 'Choose a part of a fictional checkout project to see how the team works.'
  $('#picker').hidden = false
  $('#example').hidden = true
  $('#next').textContent = 'Back to canvas'
  $('#next').onclick = () => panel.close()
  panel.showModal()
}
let zoomFrame
function scale(value) {
  finishDrag(true)
  zoom = Math.max(80,Math.min(value,110))
  map.style.setProperty('--zoom',zoom/100)
  $('#reset').textContent = zoom+'%'
  $('#reset').setAttribute('aria-label', 'Reset zoom, '+zoom+'%')
  $('#minus').disabled = zoom === 80
  $('#plus').disabled = zoom === 110
  // Track the CSS zoom transition, including quick repeated clicks.
  const follow = () => {
    draw()
    if (intro.getAnimations().some(a => a.transitionProperty === 'transform')) zoomFrame = requestAnimationFrame(follow)
  }
  cancelAnimationFrame(zoomFrame)
  zoomFrame = requestAnimationFrame(follow)
}
$('#minus').onclick = () => scale(zoom-10)
$('#plus').onclick = () => scale(zoom+10)
$('#reset').onclick = () => scale(100)
let coordsFrame
map.onpointermove = e => {
  if (matchMedia('(max-width:850px)').matches) return
  cancelAnimationFrame(coordsFrame)
  coordsFrame = requestAnimationFrame(() => updateCoords(e))
}
function updateCoords(e) {
  const r = map.getBoundingClientRect()
  const format = v => String(Math.round(v*100/zoom)).padStart(5,' ')
  $('#coords').textContent = 'X '+format(e.clientX-r.left-r.width/2)+'　 Y '+format(e.clientY-r.top-r.height/2)
}

function drawBlueprint() {
  const motion = matchMedia('(prefers-reduced-motion: reduce)')
  const animations = document.getAnimations().filter(a =>
    ['grid-in', 'frame-in', 'ink-in', 'enter'].includes(a.animationName)
  )
  const restore = []
  function animate(element, keyframes, delay, duration) {
    animations.push(element.animate(keyframes, {
      delay, duration, fill: 'backwards', easing: 'cubic-bezier(.4,0,.2,1)'
    }))
  }

  nodes.forEach((node, i) => {
    const lag = i * 65
    const connection = routes.children[i]
    const line = connection.querySelector('path')
    const length = line.getTotalLength()
    // Routes are stored outside-in, so sweep backwards from the headline.
    animate(line, [
      { strokeDasharray: length, strokeDashoffset: -length, opacity: 0 },
      { strokeDasharray: length, strokeDashoffset: 0, opacity: .65 }
    ], 370 + lag, 440)
    const [outer, inner] = connection.querySelectorAll('circle')
    animate(inner, {opacity: [0, 1]}, 320 + lag, 130)
    animate(outer, {opacity: [0, 1]}, 700 + lag, 140)

    // Give repeated sheets and blocks their own stroke timing. Restore
    // the original SVG references once the opening is complete.
    const art = node.querySelector('.art')
    const original = [...art.childNodes]
    const drawing = art.cloneNode(true)
    for (const use of drawing.querySelectorAll('use')) {
      const group = $(use.getAttribute('href')).cloneNode(true)
      group.removeAttribute('id')
      group.setAttribute('transform', 'translate(' + use.x.baseVal.value + ' ' + use.y.baseVal.value + ')')
      if (use.hasAttribute('class')) group.setAttribute('class', use.getAttribute('class'))
      use.replaceWith(group)
    }
    art.replaceChildren(...drawing.childNodes)
    const strokes = art.querySelectorAll('path:not(.guide), circle')
    strokes.forEach((stroke, j) => {
      const dash = stroke.getTotalLength() + 1
      const start = 655 + lag + j * 380 / strokes.length
      animate(stroke, [
        {strokeDasharray: dash, strokeDashoffset: dash, fillOpacity: 0, opacity: 0},
        {strokeDasharray: dash, strokeDashoffset: dash * .8, fillOpacity: 0, opacity: 1, offset: .25},
        {strokeDasharray: dash, strokeDashoffset: 0, fillOpacity: 1, opacity: 1}
      ], start, 560)
    })
    art.querySelectorAll('.accent').forEach(accent => {
      animate(accent, [{fill: 'var(--paper)'}, {fill: 'var(--hot)'}], 1480 + lag, 300)
    })
    restore.push(() => art.replaceChildren(...original))
  })

  const skip = () => animations.forEach(animation => animation.finish())
  const events = new AbortController()
  for (const event of ['pointerdown', 'keydown', 'scroll']) {
    window.addEventListener(event, skip, {once: true, signal: events.signal})
  }
  motion.addEventListener('change', skip, {signal: events.signal})
  Promise.allSettled(animations.map(animation => animation.finished)).then(() => {
    events.abort()
    restore.forEach(reset => reset())
  })
}
document.addEventListener('docenv:sample', event => {
  if (event.detail === 4) showOverview()
  else show(event.detail)
})
