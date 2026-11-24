import './style.css'
import { Editor } from '@tiptap/core'
import StarterKit from '@tiptap/starter-kit'
import Collaboration from '@tiptap/extension-collaboration'
import CollaborationCaret from '@tiptap/extension-collaboration-caret'
import { WebsocketProvider } from 'y-websocket'
import * as Y from 'yjs'

const get = id => document.getElementById(id)
const canvas = get('canvas')
const overlay = get('document')
const room = new Y.Doc()
const cards = room.getMap('cards')
const titles = room.getMap('titles')
const lines = room.getMap('lines')
const socket = new WebsocketProvider('ws://' + location.host + '/sync', 'project', room, {
  disableBc: true,
})
const person = {
  name: new URLSearchParams(location.search).get('name')?.slice(0, 30) || 'Guest ' + String(room.clientID).slice(-4),
  color: ['#2159c5', '#a52762', '#08785c', '#945b00'][room.clientID % 4],
}

const view = { x: 0, y: 0, scale: 1 }
let selected = null
let selectedLine = null
let active = null
let editor = null
let pointer = null
let synced = false
let pendingLine = null
let renderFrame = 0
let selectionTimer = 0

function updateConnection() {
  get('connection').textContent = synced ? 'Connected' : 'Connecting…'
  get('create').disabled = !synced
}

socket.on('synced', ready => {
  synced = ready
  updateConnection()
})
socket.on('status', ({ status }) => {
  if (status !== 'connected') {
    synced = false
    updateConnection()
  }
})
room.on('update', () => {
  queueRender()
})

function queueRender() {
  if (!renderFrame) renderFrame = requestAnimationFrame(() => {
    renderFrame = 0
    render()
  })
}

function label(id) {
  return titles.get(id)?.trim() || 'Untitled'
}

function fragmentText(node) {
  if (node instanceof Y.XmlText) {
    return node.toDelta().map(part => typeof part.insert === 'string' ? part.insert : '').join('')
  }
  return node.toArray().map(fragmentText).join(' ')
}

function drawLine(start, end, id) {
  const line = document.createElementNS('http://www.w3.org/2000/svg', 'line')
  for (const [name, value] of Object.entries({ x1: start.x, y1: start.y, x2: end.x, y2: end.y })) {
    line.setAttribute(name, value)
  }
  if (id) {
    line.dataset.line = id
    line.classList.toggle('selected', id === selectedLine)
  } else {
    line.classList.add('pending')
  }
  get('lines').append(line)
}

function center(position) {
  return { x: position.x + 104, y: position.y + 48 }
}

function render() {
  get('plane').style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.scale})`
  get('reset-view').textContent = Math.round(view.scale * 100) + '%'
  get('empty').hidden = !!cards.size || !!active
  get('remove-line').hidden = !selectedLine
  get('cards').replaceChildren()
  get('lines').replaceChildren()
  for (const [id, position] of cards) {
    const card = document.createElement('div')
    card.className = 'card'
    card.classList.toggle('selected', id === selected || id === active)
    card.dataset.card = id
    card.style.left = position.x + 'px'
    card.style.top = position.y + 'px'
    const title = document.createElement('button')
    title.className = 'card-title'
    title.textContent = label(id)
    title.title = 'Double-click to open, or press Enter'
    title.addEventListener('keydown', event => {
      if (event.key === 'Enter') openDocument(id)
    })
    const preview = document.createElement('span')
    preview.textContent = fragmentText(room.getXmlFragment('body:' + id)).trim().slice(0, 110) || 'Empty document'
    if (id === selected) {
      const handle = document.createElement('button')
      handle.className = 'handle'
      handle.setAttribute('aria-label', 'Connect ' + label(id))
      card.append(handle)
    }
    card.append(title, preview)
    get('cards').append(card)
  }
  for (const [id, { from, to }] of lines) {
    if (cards.has(from) && cards.has(to)) drawLine(center(cards.get(from)), center(cards.get(to)), id)
  }
  if (pendingLine && cards.has(pendingLine.id)) {
    drawLine(center(cards.get(pendingLine.id)), pendingLine.point)
  }
  if (active && document.activeElement !== get('title')) get('title').value = titles.get(active) || ''
}

function showPresence() {
  const peers = [...socket.awareness.getStates().values()]
    .filter(state => state.document === active && state.user)
    .map(state => state.user.name)
  get('presence').textContent = peers.join(' · ')
}
socket.awareness.on('change', showPresence)

function openDocument(id) {
  if (!cards.has(id) || active === id) return
  if (editor) closeDocument()
  active = selected = id
  overlay.hidden = false
  get('title').value = titles.get(id) || ''
  socket.awareness.setLocalStateField('document', id)
  editor = new Editor({
    element: get('editor'),
    extensions: [
      StarterKit.configure({ undoRedo: false }),
      Collaboration.configure({ document: room, field: 'body:' + id }),
      CollaborationCaret.configure({ provider: socket, user: person }),
    ],
    editorProps: { attributes: { 'aria-label': 'Document content' } },
  })
  overlay.getAnimations().forEach(animation => animation.cancel())
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const card = get('cards').querySelector('[data-card="' + id + '"]')?.getBoundingClientRect()
    const target = overlay.getBoundingClientRect()
    const x = card ? card.x + card.width / 2 - target.x - target.width / 2 : 0
    const y = card ? card.y + card.height / 2 - target.y - target.height / 2 : 0
    overlay.animate([
      { transform: `translate(${x}px, ${y}px) scale(.24)`, opacity: 0 },
      { transform: 'translate(0, 0) scale(1)', opacity: 1 },
    ], { duration: 245, easing: 'cubic-bezier(.2,.75,.25,1)' })
  }
  showPresence()
  queueRender()
}

function closeDocument() {
  editor?.destroy()
  editor = null
  active = null
  socket.awareness.setLocalStateField('cursor', null)
  socket.awareness.setLocalStateField('document', null)
  overlay.classList.remove('fullscreen')
  get('fullscreen').textContent = 'Full screen'
  overlay.hidden = true
  queueRender()
}

get('close-document').onclick = closeDocument
get('fullscreen').onclick = () => {
  const full = overlay.classList.toggle('fullscreen')
  get('fullscreen').textContent = full ? 'Exit full screen' : 'Full screen'
}
get('title').oninput = event => {
  if (active) titles.set(active, event.target.value)
}
get('title').onblur = queueRender
get('bold').onclick = () => editor?.chain().focus().toggleBold().run()
get('heading').onclick = () => editor?.chain().focus().toggleHeading({ level: 2 }).run()
get('bullet').onclick = () => editor?.chain().focus().toggleBulletList().run()
get('code').onclick = () => editor?.chain().focus().toggleCodeBlock().run()

function world(clientX, clientY) {
  const rect = canvas.getBoundingClientRect()
  return { x: (clientX - rect.left - view.x) / view.scale, y: (clientY - rect.top - view.y) / view.scale }
}

get('create').onclick = () => {
  const rect = canvas.getBoundingClientRect()
  const point = world(rect.left + rect.width / 2, rect.top + rect.height / 2)
  const id = crypto.randomUUID()
  const position = { x: point.x - 104, y: point.y - 48 }
  while ([...cards.values()].some(card => Math.abs(card.x - position.x) < 216 && Math.abs(card.y - position.y) < 104)) {
    position.x += 38
    position.y += 108
  }
  cards.set(id, position)
  openDocument(id)
  get('title').focus()
}

function cardAt(event) {
  return event.target.closest('[data-card]')?.dataset.card
}

canvas.addEventListener('dblclick', event => {
  const id = cardAt(event)
  if (id) openDocument(id)
})

canvas.addEventListener('pointerdown', event => {
  if (event.button !== 0 || event.target.closest('#canvas-tools, #document')) return
  const id = cardAt(event)
  const line = event.target.dataset.line
  if (line) {
    selectedLine = line
    selected = null
    queueRender()
    return
  }

  pointer = { pointerId: event.pointerId, id, x: event.clientX, y: event.clientY }
  if (event.target.closest('.handle')) {
    pendingLine = { id, point: world(event.clientX, event.clientY) }
    pointer.mode = 'line'
    canvas.setPointerCapture(event.pointerId)
  } else if (id) {
    pointer.mode = 'card'
    pointer.origin = cards.get(id)
    selected = id
  } else {
    pointer.mode = 'pan'
    pointer.origin = { ...view }
    selected = null
  }
  selectedLine = null
  // Keep the original target through a click so the browser can deliver a double-click.
  if (!id || pointer.mode === 'line') queueRender()
})

canvas.addEventListener('pointermove', event => {
  if (!pointer || pointer.pointerId !== event.pointerId) return
  const dx = event.clientX - pointer.x
  const dy = event.clientY - pointer.y
  if (!pointer.dragging && Math.hypot(dx, dy) < 4) return
  pointer.dragging = true
  if (!canvas.hasPointerCapture(event.pointerId)) canvas.setPointerCapture(event.pointerId)
  if (pointer.mode === 'card') {
    cards.set(pointer.id, { x: pointer.origin.x + dx / view.scale, y: pointer.origin.y + dy / view.scale })
  } else if (pointer.mode === 'line') {
    pendingLine.point = world(event.clientX, event.clientY)
  } else {
    view.x = pointer.origin.x + dx
    view.y = pointer.origin.y + dy
  }
  queueRender()
})

function endPointer(event) {
  if (!pointer || pointer.pointerId !== event.pointerId) return
  if (pointer.mode === 'line' && event.type === 'pointerup') {
    const target = document.elementFromPoint(event.clientX, event.clientY)?.closest('[data-card]')?.dataset.card
    if (target && target !== pointer.id) {
      const [a, b] = [target, pointer.id].sort()
      const id = a + ':' + b
      if (!lines.has(id)) lines.set(id, { from: pointer.id, to: target })
    }
  }
  pendingLine = null
  const clickedCard = pointer.mode === 'card' && !pointer.dragging
  pointer = null
  if (clickedCard) {
    // Keep card DOM stable for successive clicks while revealing the handle.
    for (const card of get('cards').children) card.classList.toggle('selected', card.dataset.card === selected)
    window.clearTimeout(selectionTimer)
    selectionTimer = window.setTimeout(() => {
      if (!pointer) queueRender()
    }, 260)
  } else queueRender()
}
canvas.addEventListener('pointerup', endPointer)
canvas.addEventListener('pointercancel', endPointer)

get('remove-line').onclick = () => {
  if (selectedLine) lines.delete(selectedLine)
  selectedLine = null
  queueRender()
}

function zoom(factor, clientX, clientY) {
  const rect = canvas.getBoundingClientRect()
  const x = (clientX ?? rect.left + rect.width / 2) - rect.left
  const y = (clientY ?? rect.top + rect.height / 2) - rect.top
  const scale = Math.min(2.4, Math.max(0.3, view.scale * factor))
  view.x = x - (x - view.x) * scale / view.scale
  view.y = y - (y - view.y) * scale / view.scale
  view.scale = scale
  queueRender()
}
canvas.addEventListener('wheel', event => {
  if (event.target.closest('#document') || !event.deltaY) return
  event.preventDefault()
  if (active && event.ctrlKey && event.deltaY > 0) {
    closeDocument()
    return
  }
  zoom(Math.exp(-event.deltaY * 0.002), event.clientX, event.clientY)
}, { passive: false })

get('zoom-out').onclick = () => zoom(0.8)
get('zoom-in').onclick = () => zoom(1.25)
get('reset-view').onclick = () => {
  Object.assign(view, { x: 0, y: 0, scale: 1 })
  queueRender()
}
document.addEventListener('keydown', event => {
  if (event.key !== 'Escape' || !active) return
  if (overlay.classList.contains('fullscreen')) get('fullscreen').click()
  else closeDocument()
})
render()
