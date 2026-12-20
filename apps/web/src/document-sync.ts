import * as Y from 'yjs'
import { Awareness } from 'y-protocols/awareness'
import { connectPresence, type Participant } from './document-presence'

export type SavedVersion = { title: string; state: string; liveVersion: string; generation: string }

export type SaveStatus = 'local' | 'saved' | 'saving' | 'retrying' | 'blocked'

export function connectDocument(url: string, callbacks: {
  onReady: (document: Y.Doc, awareness: Awareness, generation: string) => void
  onRestore: (pending: boolean) => void
  onParticipants: (people: Participant[]) => void
  onStatus: (status: SaveStatus) => void
  onUnavailable: () => void
  onLoadError: () => void
  onSessionExpired: () => void
  visualsOnly: boolean
  canWrite: () => boolean
}) {
  const document = new Y.Doc()
  const awareness = new Awareness(document)
  const presence = connectPresence(url, awareness, callbacks.onParticipants, callbacks.canWrite)
  const remote = Symbol('server update')
  const requests = new AbortController()
  let stream: EventSource | undefined
  let retryStream: number | undefined
  let retrySave: number | undefined
  let retryPull: number | undefined
  let pending: Uint8Array[] = []
  let saving = false
  let blocked = false
  let pulling = false
  let pullAgain = false
  let loaded = false
  let generation = ''

  function restored() {
    if (requests.signal.aborted) return
    requests.abort()
    stream?.close()
    presence.pause()
    window.clearTimeout(retryPull)
    window.clearTimeout(retrySave)
    callbacks.onStatus('local')
    callbacks.onRestore(saving || blocked || pending.length > 0)
    blocked = true
  }

  async function pull() {
    if (requests.signal.aborted) return
    if (pulling) {
      pullAgain = true
      return
    }
    window.clearTimeout(retryPull)
    pulling = true
    try {
      const response = await fetch(url, { signal: requests.signal })
      if (requests.signal.aborted) return
      if (response.status === 401) {
        callbacks.onSessionExpired()
        return
      }
      if (response.status === 404) {
        blocked = true
        presence.pause()
        callbacks.onUnavailable()
        stream?.close()
        window.clearTimeout(retryStream)
        return
      }
      if (!response.ok) throw new Error('Document request failed')

      const version: SavedVersion = await response.json()
      if (requests.signal.aborted) return
      if (loaded && generation !== version.generation) return restored()
      generation = version.generation
      Y.applyUpdate(document, Uint8Array.from(atob(version.state), (character) => character.charCodeAt(0)), remote)
      if (!loaded) {
        loaded = true
        callbacks.onReady(document, awareness, generation)
        startStream()
      }
    } catch {
      if (requests.signal.aborted) return
      if (loaded) retryPull = window.setTimeout(() => void pull(), 2_000)
      else callbacks.onLoadError()
    } finally {
      pulling = false
      if (pullAgain && !requests.signal.aborted) {
        pullAgain = false
        void pull()
      }
    }
  }

  function startStream() {
    const events = new EventSource(url + '/events')
    stream = events
    events.onopen = presence.join
    events.addEventListener('document', () => void pull())
    events.addEventListener('presence', (event) => presence.receive(event as MessageEvent<string>))
    events.onerror = () => {
      presence.pause()
      void pull()
      if (events.readyState === EventSource.CLOSED) retryStream = window.setTimeout(startStream, 3_000)
    }
  }

  async function save() {
    if (saving || blocked || !pending.length || requests.signal.aborted) return
    saving = true
    const batch = pending
    pending = []
    callbacks.onStatus('saving')
    try {
      const bytes = Y.mergeUpdates(batch)
      let binary = ''
      for (const byte of bytes) binary += String.fromCharCode(byte)
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ update: btoa(binary), generation, visualsOnly: callbacks.visualsOnly }),
        signal: requests.signal,
      })
      if (requests.signal.aborted) return
      if (response.status === 401) {
        blocked = true
        callbacks.onSessionExpired()
        return
      }
      if (response.status === 409) return restored()
      if (response.status >= 400 && response.status < 500) {
        blocked = true
        callbacks.onStatus('blocked')
        return
      }
      if (!response.ok) throw new Error('Save failed')
      if (!pending.length) callbacks.onStatus('saved')
    } catch {
      if (requests.signal.aborted) return
      pending = [...batch, ...pending]
      callbacks.onStatus('retrying')
      retrySave = window.setTimeout(() => {
        retrySave = undefined
        void save()
      }, 2_000)
    } finally {
      saving = false
      if (retrySave === undefined && !requests.signal.aborted) void save()
    }
  }

  document.on('update', (update, origin) => {
    if (origin === remote || blocked || !callbacks.canWrite()) return
    pending.push(update)
    if (retrySave === undefined) void save()
  })
  void pull()
  return () => {
    requests.abort()
    presence.close()
    stream?.close()
    window.clearTimeout(retryStream)
    window.clearTimeout(retrySave)
    window.clearTimeout(retryPull)
    document.destroy()
  }
}
