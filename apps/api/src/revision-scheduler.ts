import type { FastifyInstance } from 'fastify'
import type { Pool } from 'pg'
import { captureRevision, stateFields, transaction, type DocumentState } from './revision-storage.js'

// A short transaction per document keeps unrelated editors free to save.
// The deadline and contributors live in PostgreSQL, including across restarts.
export async function captureDueRevisions(database: Pool) {
  let count = 0
  while (count < 50) {
    const captured = await transaction(database, async client => {
      const { rows: [doc] } = await client.query<DocumentState>(
        `SELECT ${stateFields} FROM documents d
         WHERE revision_due_at <= now()
         ORDER BY revision_due_at, id LIMIT 1 FOR UPDATE SKIP LOCKED`,
      )
      if (!doc) return false
      await captureRevision(client, doc)
      return true
    })
    if (!captured) break
    count++
  }
  return count
}

export function registerRevisionScheduler(app: FastifyInstance, database: Pool) {
  let timer: NodeJS.Timeout | undefined
  let stopped = false
  let running: Promise<void> | undefined

  async function scan() {
    let delay = 15_000
    try {
      if (await captureDueRevisions(database) === 50) delay = 0
    } catch (error) {
      app.log.error(error, 'Could not capture scheduled document revisions')
    }
    if (!stopped) {
      timer = setTimeout(() => { running = scan() }, delay)
      timer.unref()
    }
  }

  app.addHook('onReady', async () => {
    running = scan()
    await running
  })
  app.addHook('preClose', async () => {
    stopped = true
    clearTimeout(timer)
    await running
  })
}
