import type { ServerResponse } from 'node:http'

export function createProjectEvents(eventName: 'canvas' | 'document') {
  const projects = new Map<string, Set<() => void>>()
  const streams = new Set<() => void>()

  function subscribe(projectId: string, response: ServerResponse, canRead: () => Promise<boolean>) {
    const key = projectId.toLowerCase()
    const listeners = projects.get(key) ?? new Set<() => void>()
    projects.set(key, listeners)
    let closed = false
    let checking = false
    let changed = false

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
      if (checking || closed) return
      checking = true
      try {
        if (!await canRead()) {
          close()
          return
        }
        if (closed) return
        const message = changed ? `event: ${eventName}\ndata: {}\n\n` : ': heartbeat\n\n'
        changed = false
        if (!response.write(message)) close()
      } catch {
        close()
      } finally {
        checking = false
      }
    }

    function invalidate() {
      changed = true
      void flush()
    }

    const heartbeat = setInterval(() => void flush(), 20_000)
    listeners.add(invalidate)
    streams.add(close)
    response.once('close', close)
    invalidate()
  }

  return {
    subscribe,
    publish(projectId: string) {
      for (const listener of projects.get(projectId.toLowerCase()) ?? []) listener()
    },
    close() {
      for (const close of streams) close()
    },
  }
}
