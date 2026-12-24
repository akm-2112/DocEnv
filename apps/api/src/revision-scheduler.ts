import type { FastifyInstance } from 'fastify'
import type { Pool } from 'pg'
import { purgeTrash, trashBatchSize } from './document-trash.js'
import { pruneRevisionBatch, retentionBatchSize } from './revision-retention.js'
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
  schedule(app, 'capture', 15_000, async () => (await captureDueRevisions(database)) === 50)
  schedule(app, 'retention', 60_000, async () => {
    const removed = await pruneRevisionBatch(database)
    if (removed) app.log.info({ removed }, 'Pruned expired document revisions')
    return removed === retentionBatchSize
  })
  schedule(app, 'trash', 60 * 60_000, async () => {
    const removed = await purgeTrash(database)
    if (removed) app.log.info({ removed }, 'Permanently deleted expired documents')
    return removed === trashBatchSize
  })
}

// Each job runs independently, with a short pause between full batches.
function schedule(app: FastifyInstance, job: string, interval: number, work: () => Promise<boolean>) {
  let timer: NodeJS.Timeout | undefined
  let stopped = false
  let running: Promise<void> | undefined

  async function scan() {
    let delay = interval
    try {
      if (await work()) delay = 100
    } catch (error) {
      app.log.error({ err: error, job }, 'Revision job failed')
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
