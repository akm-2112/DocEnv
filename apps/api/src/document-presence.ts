import { z } from 'zod'

const uint32 = z.number().int().min(0).max(0xffff_ffff)
const relativeId = z.object({ client: uint32, clock: z.number().int().nonnegative() })
const relativePosition = z.object({
  type: relativeId.nullable().optional(),
  tname: z.literal('body').nullable().optional(),
  item: relativeId.nullable().optional(),
  assoc: z.number().int().optional(),
})
export const presenceBody = z.object({
  cursor: z.object({ anchor: relativePosition, head: relativePosition }).nullable(),
})
export const presenceClientId = z.string().regex(/^\d{1,10}$/).transform(Number).pipe(uint32)

type Cursor = z.infer<typeof presenceBody>['cursor']
type Participant = { clientId: number; name: string; color: string; cursor: Cursor }
type Entry = { participant: Participant; sessionId: string; expiresAt: number }
const colors = ['#2563eb', '#9333ea', '#047857', '#be185d', '#b45309', '#0e7490']

export function createDocumentPresence(publish: (documentId: string, participants: Participant[]) => void) {
  const rooms = new Map<string, Map<number, Entry>>()

  function list(documentId: string) {
    return Array.from(rooms.get(documentId)?.values() ?? [], ({ participant }) => participant)
  }

  function changed(documentId: string, room: Map<number, Entry>) {
    if (!room.size) rooms.delete(documentId)
    publish(documentId, list(documentId))
  }

  const cleanup = setInterval(() => {
    const now = Date.now()
    for (const [documentId, room] of rooms) {
      const previousSize = room.size
      for (const [clientId, entry] of room) {
        if (entry.expiresAt <= now) room.delete(clientId)
      }
      if (room.size !== previousSize) changed(documentId, room)
    }
  }, 5_000).unref()

  return {
    list,
    update(documentId: string, clientId: number, sessionId: string, name: string, cursor: Cursor) {
      const room = rooms.get(documentId) ?? new Map<number, Entry>()
      const existing = room.get(clientId)
      if (existing && existing.sessionId !== sessionId) return false
      rooms.set(documentId, room)
      room.set(clientId, { participant: { clientId, name, color: colors[clientId % colors.length], cursor },
        sessionId, expiresAt: Date.now() + 35_000 })
      changed(documentId, room)
      return true
    },
    leave(documentId: string, clientId: number, sessionId: string) {
      const room = rooms.get(documentId)
      if (room?.get(clientId)?.sessionId !== sessionId) return
      room.delete(clientId)
      changed(documentId, room)
    },
    close() {
      clearInterval(cleanup)
      rooms.clear()
    },
  }
}
