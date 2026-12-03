import * as encoding from 'lib0/encoding'
import { applyAwarenessUpdate, removeAwarenessStates, type Awareness } from 'y-protocols/awareness'

export type Participant = { clientId: number; name: string; color: string }
type Presence = Participant & { cursor: unknown }

export function connectPresence(url: string, awareness: Awareness, onParticipants: (people: Participant[]) => void,
  canWrite: () => boolean) {
  const endpoint = `${url}/presence/${awareness.clientID}`
  let online = false
  let joined = false
  let sending: Promise<void> | undefined
  let scheduled: number | undefined
  let previousRoster = ''

  function send() {
    if (!online || sending) return
    const cursor = canWrite() ? awareness.getLocalState()?.cursor ?? null : null
    sending = fetch(endpoint, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ cursor }),
    }).then(() => {}, () => {}).finally(() => { sending = undefined })
  }

  function queue() {
    if (!online || scheduled !== undefined) return
    scheduled = window.setTimeout(() => {
      scheduled = undefined
      if (sending) queue()
      else send()
    }, 120)
  }

  function localChanged({ added, updated }: { added: number[]; updated: number[] }) {
    if (added.includes(awareness.clientID) || updated.includes(awareness.clientID)) queue()
  }

  function receive(event: MessageEvent<string>) {
    const people: Presence[] = JSON.parse(event.data)
    const roster = people.map(({ clientId, name, color }) => ({ clientId, name, color }))
    const serialized = JSON.stringify(roster)
    if (previousRoster !== serialized) {
      previousRoster = serialized
      onParticipants(roster)
    }

    const others = people.filter(({ clientId }) => clientId !== awareness.clientID)
    const active = new Set(others.map(({ clientId }) => clientId))
    removeAwarenessStates(awareness, [...awareness.getStates().keys()].filter((id) => id !== awareness.clientID && !active.has(id)), 'server')

    // The server sends authoritative snapshots. Advance the remote awareness clocks locally.
    const update = encoding.createEncoder()
    encoding.writeVarUint(update, others.length)
    for (const { clientId, name, color, cursor } of others) {
      encoding.writeVarUint(update, clientId)
      encoding.writeVarUint(update, (awareness.meta.get(clientId)?.clock ?? 0) + 1)
      encoding.writeVarString(update, JSON.stringify({ user: { name, color }, cursor }))
    }
    applyAwarenessUpdate(awareness, encoding.toUint8Array(update), 'server')
  }

  awareness.on('change', localChanged)
  const heartbeat = window.setInterval(queue, 12_000)
  return {
    receive,
    join() {
      online = true
      joined = true
      queue()
    },
    pause() {
      online = false
      previousRoster = ''
      onParticipants([])
      removeAwarenessStates(awareness, [...awareness.getStates().keys()].filter((id) => id !== awareness.clientID), 'server')
    },
    close() {
      online = false
      window.clearTimeout(scheduled)
      window.clearInterval(heartbeat)
      awareness.off('change', localChanged)
      if (!joined) return
      const leave = () => fetch(endpoint, { method: 'DELETE', keepalive: true }).catch(() => {})
      if (sending) void sending.then(leave)
      else void leave()
    },
  }
}
