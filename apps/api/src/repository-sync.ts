import { createHash, randomUUID } from 'node:crypto'
import type { FastifyInstance } from 'fastify'
import type { Pool } from 'pg'
import { z } from 'zod'
import { findDocumentPosition } from './document-placement.js'
import { aiAccess, lockWriteAccess, personalAccess } from './personal-tokens.js'
import { needsMermaidRefresh } from './repository-diagrams.js'
import { repositoryMarkdown } from './repository-markdown.js'
import { captureRevision, stateFields, transaction, type DocumentState } from './revision-storage.js'

const ids = z.object({ projectId: z.uuid().toLowerCase(), repositoryId: z.uuid().toLowerCase() })
const hash = z.string().regex(/^[0-9a-f]{64}$/)
const input = z.object({
  path: z.string().max(1024).regex(/\.md$/i).refine(path =>
    !/[\\:\u0000]/.test(path) && path.toLowerCase().split('/').every(part => !['', '.', '..', '.git'].includes(part))),
  expected: z.object({ path: z.string(), publishedHash: hash, gitHash: z.union([hash, z.literal('')]),
    state: z.enum(['synced', 'paused', 'missing']) }).strict().nullable(),
  workingTree: z.boolean(),
  state: z.enum(['synced', 'paused', 'missing']),
  markdown: z.string().optional(),
}).strict()

export function registerRepositorySync(app: FastifyInstance, database: Pool, origin: string,
  notify: (projectId: string, documentId: string) => void) {
  app.put('/projects/:projectId/repositories/:repositoryId/sources', async (request, reply) => {
    if (request.headers.origin && request.headers.origin !== origin) return reply.code(403).send()
    const principal = await personalAccess(database, request, reply)
    if (!principal) return reply
    const params = ids.safeParse(request.params)
    if (!params.success) return reply.code(404).send()
    const { projectId, repositoryId } = params.data
    const grant = principal.projects.find(item => item.projectId === projectId)
    if (!grant) return reply.code(404).send()
    if (aiAccess(grant) !== 'write') return reply.code(403).send()
    const parsed = input.safeParse(request.body)
    if (!parsed.success) return reply.code(400).send()
    const { path, expected, workingTree, state, markdown } = parsed.data
    if ((expected && expected.path !== path) || (state === 'synced') !== (markdown !== undefined) || (!expected && !markdown)) return reply.code(400).send()
    const digest = markdown === undefined ? null : createHash('sha256').update(markdown).digest('hex')
    const changed = digest !== null && digest !== expected?.publishedHash

    const result = await transaction(database, async client => {
      // Serialize new paths with other canvas creates. Existing paths use the
      // source and document locks so placement and connections remain intact.
      if (!expected) await client.query('SELECT id FROM projects WHERE id = $1 FOR UPDATE', [projectId])
      const key = [projectId, repositoryId, path]
      const { rows: [source] } = await client.query(
        `SELECT s.*, d.ai_policy, d.content, d.collaboration_state, ${needsMermaidRefresh} AS refresh FROM repository_sources s JOIN documents d ON d.id = s.document_id
         WHERE s.project_id = $1 AND s.repository_id = $2 AND s.path = $3 FOR UPDATE OF s, d`, key)
      if (!(await lockWriteAccess(client, principal, projectId)).rowCount ||
          aiAccess(grant, source?.ai_policy) !== 'write') return { status: 403 }
      if (expected ? !source || source.published_hash !== expected.publishedHash ||
          (source.git_hash ?? '') !== expected.gitHash || source.state !== expected.state : source) return { status: 409 }
      if (!workingTree && source && source.git_hash !== source.published_hash &&
          state !== 'paused' && digest !== source.published_hash) return { status: 409 }

      const documentId = source?.document_id ?? randomUUID()
      const gitHash = workingTree || !digest ? source?.git_hash ?? null : digest
      let revisionId
      if ((changed || source?.refresh) && markdown !== undefined) {
        const body = repositoryMarkdown(path, markdown, source?.content, source?.collaboration_state)
        if (!body) return { status: 422 }
        if (!source) {
          const cards = await client.query('SELECT canvas_x AS x, canvas_y AS y FROM documents WHERE project_id = $1 ORDER BY created_at, id', [projectId])
          const position = findDocumentPosition(cards.rows, { x: 0, y: 0, width: 1200, height: 800 })
          if (!position) return { status: 409 }
          await client.query('INSERT INTO documents (id, project_id, canvas_x, canvas_y) VALUES ($1,$2,$3,$4)',
            [documentId, projectId, position.x, position.y])
          await client.query(`INSERT INTO repository_sources
            (project_id, repository_id, path, document_id, published_hash, git_hash, state)
            VALUES ($1,$2,$3,$4,$5,$6,'synced')`, [...key, documentId, digest, gitHash])
        }
        const { rows: [saved] } = await client.query<DocumentState>(
          `UPDATE documents d SET title = $2, content = $3::jsonb, collaboration_state = $4,
           content_version = content_version + 1, collaboration_generation = collaboration_generation + $5
           WHERE id = $1 RETURNING ${stateFields}`, [documentId, body.title, body.content, body.state, source ? 1 : 0])
        const revision = await captureRevision(client, saved, { sync: true, userId: principal.userId, tokenId: principal.tokenId })
        revisionId = revision.id
      }
      if (source) {
        await client.query(`UPDATE repository_sources SET published_hash = COALESCE($2, published_hash),
          git_hash = $3, state = $4 WHERE document_id = $1`, [documentId, digest, gitHash, state])
      }
      return { status: 200, documentId, revisionId }
    })
    if (!result.documentId) return reply.code(result.status).send()
    notify(projectId, result.documentId)
    return { documentId: result.documentId, revisionId: result.revisionId }
  })
}
