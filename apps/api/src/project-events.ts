import type { ServerResponse } from 'node:http'

export function createProjectEvents(eventName: 'canvas' | 'document') {
  type Event = 'canvas' | 'document' | 'presence' | 'visuals'
  const projects = new Map<string, Set<(event: Event, data: unknown) => void>>()
  const streams = new Map<() => void, () => void>()

  function subscribe(projectId: string, response: ServerResponse, canRead: () => Promise<boolean>, presence?: unknown) {
    const key = projectId.toLowerCase()
    const listeners = projects.get(key) ?? new Set<(event: Event, data: unknown) => void>()
    projects.set(key, listeners)
    let closed = false
    let checking = false
    let again = false
    const pending = new Map<Event, unknown>([[eventName, {}]])
    if (presence !== undefined) pending.set('presence', presence)

    function close() {
      if (closed) return
      closed = true
      clearInterval(heartbeat)
      listeners.delete(invalidate)
      if (!listeners.size) projects.delete(key)
      streams.delete(close)
      response.end()
    }

    async function flush() {
      if (closed) return
      // Access may have changed since the running check read it.
      if (checking) {
        again = true
        return
      }
      checking = true
      try {
        if (!await canRead()) {
          close()
          return
        }
        if (closed) return
        const message = Array.from(pending, ([name, data]) => `event: ${name}\ndata: ${JSON.stringify(data)}\n\n`).join('')
        pending.clear()
        if (!response.write(message || ': heartbeat\n\n')) close()
      } catch {
        close()
      } finally {
        checking = false
      }
      if (again) {
        again = false
        void flush()
      }
    }

    function invalidate(event: Event, data: unknown) {
      pending.set(event, data)
      void flush()
    }

    const heartbeat = setInterval(() => void flush(), 20_000)
    listeners.add(invalidate)
    streams.set(close, () => void flush())
    response.once('close', close)
    void flush()
  }

  return {
    subscribe,
    publish(projectId: string, event: Event = eventName, data: unknown = {}) {
      for (const listener of projects.get(projectId.toLowerCase()) ?? []) listener(event, data)
    },
    // Close every stream whose reader has lost access, without waiting for a heartbeat.
    recheck() {
      for (const check of [...streams.values()]) check()
    },
    close() {
      for (const close of [...streams.keys()]) close()
    },
  }
}
