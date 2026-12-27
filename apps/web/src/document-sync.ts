import type { DraftCapture } from './document-draft'
import * as Y from 'yjs'
import { Awareness } from 'y-protocols/awareness'
import { connectPresence, type Participant } from './document-presence'

export type SavedVersion = { title: string; state: string; liveVersion: string; generation: string }

export type SaveStatus = 'local' | 'saved' | 'saving' | 'retrying' | 'blocked' | 'too-large'

export function connectDocument(url: string, callbacks: {
  capture: DraftCapture
  onReady: (document: Y.Doc, awareness: Awareness, generation: string) => void
  onRestore: (pending: boolean) => void
  onParticipants: (people: Participant[]) => void
  onStatus: (status: SaveStatus) => void
  onUnavailable: (unsaved: boolean) => void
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
  const { capture } = callbacks
  const headers = { 'X-DocEnv-User': capture.scope.userId }
  let inFlight: Uint8Array[] = []
  let saving = false
  let blocked = false
  let rejected = false
  let accessDenied = false
  let pulling = false
  let pullAgain = false
  let loaded = false
  let generation = ''

  capture.hasPendingBody = () => pending.length > 0 || inFlight.length > 0 || rejected
  capture.readBody = includeClean => {
    if (!loaded) return
    const edits = [...inFlight, ...pending]
    const local = blocked && !accessDenied
    if (!includeClean && !edits.length && !local && !rejected) return
    return {
      generation, snapshot: Y.encodeStateAsUpdate(document), local,
      update: edits.length ? Y.mergeUpdates(edits) : undefined,
    }
  }

  function restored(recovering = false) {
    if (requests.signal.aborted) return
    requests.abort()
    stream?.close()
    presence.pause()
    window.clearTimeout(retryPull)
    window.clearTimeout(retrySave)
    callbacks.onStatus('local')
    callbacks.onRestore(recovering || saving || blocked || pending.length > 0)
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
      const draft = !loaded && capture.recovery?.body
      const response = await fetch(url, {
        signal: AbortSignal.any([requests.signal, AbortSignal.timeout(30_000)]),
        headers: draft ? { ...headers, 'X-DocEnv-Recover': '1' } : headers,
      })
      if (requests.signal.aborted) return
      if (response.status === 401) {
        callbacks.onSessionExpired()
        return
      }
      if (response.status === 404 || response.status === 403) {
        accessDenied = true
        blocked = true
        presence.pause()
        // Keep edits that never reached the server on screen.
        callbacks.onUnavailable(rejected || pending.length > 0 || inFlight.length > 0)
        stream?.close()
        window.clearTimeout(retryStream)
        return
      }
      if (!response.ok) throw new Error('Document request failed')

      const version: SavedVersion = await response.json()
      if (requests.signal.aborted) return
      if (loaded && generation !== version.generation) return restored()
      if (draft && (draft.local || draft.generation !== version.generation)) {
        // Never mix an earlier Yjs generation with a restored document.
        generation = draft.generation
        Y.applyUpdate(document, draft.snapshot, remote)
        loaded = true
        callbacks.onReady(document, awareness, generation)
        restored(true)
        return
      }
      generation = version.generation
      Y.applyUpdate(document, Uint8Array.from(atob(version.state), (character) => character.charCodeAt(0)), remote)
      if (!loaded) {
        loaded = true
        callbacks.onReady(document, awareness, generation)
        // Yjs emits only updates missing from the freshly authorized state.
        if (draft && draft.update) Y.applyUpdate(document, draft.update)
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
    inFlight = batch
    pending = []
    callbacks.onStatus('saving')
    try {
      const bytes = Y.mergeUpdates(batch)
      let binary = ''
      for (const byte of bytes) binary += String.fromCharCode(byte)
      const response = await fetch(url, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ update: btoa(binary), generation, visualsOnly: callbacks.visualsOnly }),
        signal: AbortSignal.any([requests.signal, AbortSignal.timeout(30_000)]),
      })
      if (requests.signal.aborted) return
      if (response.status === 401) {
        callbacks.onSessionExpired()
        blocked = true
        return
      }
      if (response.status === 409) return restored()
      if (response.status >= 400 && response.status < 500) {
        blocked = true
        rejected = true
        // A denied batch is still unsaved. Only a newly authorized connection
        // with the same generation may resume it after explicit recovery.
        if (response.status === 403 || response.status === 404) {
          accessDenied = true
          pending = [...batch, ...pending]
        }
        // Freeze the local copy. A later pull must not replace rejected writing.
        requests.abort()
        stream?.close()
        presence.pause()
        window.clearTimeout(retryPull)
        window.clearTimeout(retryStream)
        callbacks.onStatus(response.status === 413 ? 'too-large' : 'blocked')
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
      inFlight = []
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
    capture.hasPendingBody = undefined
    capture.readBody = undefined
    requests.abort()
    presence.close()
    stream?.close()
    window.clearTimeout(retryStream)
    window.clearTimeout(retrySave)
    window.clearTimeout(retryPull)
    document.destroy()
  }
}
