import type { FastifyInstance } from 'fastify'
import type { Pool } from 'pg'
import { z } from 'zod'
import { initialDocumentState } from './document-content.js'
import { aiAccess, personalAccess } from './personal-tokens.js'
import { captureRevision, preserveCurrentRevision, stateFields, transaction, type DocumentState } from './revision-storage.js'
import { replaceSectionBody } from './section-body.js'

const params = z.object({ projectId: z.uuid().toLowerCase(), documentId: z.uuid().toLowerCase(), sectionId: z.uuid() })
const input = z.object({ expectedLiveVersion: z.string().regex(/^\d{1,19}$/), body: z.array(z.unknown()) }).strict()

export function registerSectionUpdates(app: FastifyInstance, database: Pool, origin: string,
  notify: (projectId: string, documentId: string) => void) {
  app.put('/projects/:projectId/documents/:documentId/sections/:sectionId', async (request, reply) => {
    if (request.headers.origin && request.headers.origin !== origin) return reply.code(403).send({ message: 'Origin is not allowed' })
    const principal = await personalAccess(database, request, reply)
    if (!principal) return reply
    const ids = params.safeParse(request.params)
    const missing = { message: 'Project, document or section not found' }
    if (!ids.success) return reply.code(404).send(missing)
    const { projectId, documentId, sectionId } = ids.data
    const grant = principal.projects.find(item => item.projectId === projectId)
    if (!grant) return reply.code(404).send(missing)
    const forbidden = { message: 'AI write access is required' }
    if (aiAccess(grant) !== 'write') return reply.code(403).send(forbidden)
    const payload = input.safeParse(request.body)
    if (!payload.success) return reply.code(400).send({ message: 'Provide expectedLiveVersion and a section body array.' })
    const { expectedLiveVersion, body } = payload.data
    const { tokenId, userId } = principal
    const result = await transaction(database, async client => {
      const { rows: [doc] } = await client.query<DocumentState & { ai_policy: string }>(
        `SELECT ${stateFields}, d.ai_policy FROM documents d WHERE d.project_id = $1 AND d.id = $2 FOR UPDATE`,
        [projectId, documentId],
      )
      if (!doc) return { status: 404, body: missing }
      // Permissions may have changed while waiting on another writer. Lock
      // every grant through commit and check expiry against the wall clock.
      const access = await client.query(
        `SELECT 1 FROM personal_access_tokens t
         JOIN personal_token_projects s ON s.token_id = t.id
         JOIN projects p ON p.id = s.project_id
         JOIN workspace_memberships m ON m.workspace_id = p.workspace_id AND m.user_id = t.user_id
         JOIN project_access_grants g ON g.project_id = p.id AND g.user_id = m.user_id AND g.workspace_id = m.workspace_id
         WHERE t.id = $1 AND t.user_id = $2 AND p.id = $3 AND t.revoked_at IS NULL
           AND t.expires_at > clock_timestamp() AND $4::timestamptz > clock_timestamp() AND s.scope = 'write' AND g.role = 'edit' AND p.ai_policy = 'direct'
         FOR SHARE`, [tokenId, userId, projectId, principal.expiresAt],
      )
      if (!access.rowCount || aiAccess(grant, doc.ai_policy) !== 'write') return { status: 403, body: forbidden }
      if (doc.live_version !== expectedLiveVersion) {
        return { status: 409, body: { message: 'Document changed. Read the latest section and reconcile edits.' } }
      }
      const sync = await client.query("SELECT 1 FROM document_revisions WHERE document_id = $1 AND source = 'sync' LIMIT 1", [documentId])
      if (sync.rowCount) return { status: 403, body: { message: 'Edit repository-owned content in Git.' } }

      const patch = replaceSectionBody(doc.collaboration_state ?? initialDocumentState(doc.content), sectionId, body)
      if (patch.error) return { status: patch.error, body: { message: patch.message } }
      if (!patch.changed) return { status: 200, body: { changed: false, liveVersion: doc.live_version } }
      await preserveCurrentRevision(client, doc)
      const { rows: [saved] } = await client.query<DocumentState>(
        `UPDATE documents AS d SET collaboration_state = $2, content = $3::jsonb, content_version = content_version + 1
         WHERE id = $1 RETURNING ${stateFields}`, [documentId, patch.state, patch.content],
      )
      const revision = await captureRevision(client, saved, { userId, tokenId, sectionId })
      return { status: 200, body: { changed: true, liveVersion: saved.live_version, revisionId: revision.id } }
    })
    if ('changed' in result.body && result.body.changed) notify(projectId, documentId)
    return reply.code(result.status).send(result.body)
  })
}
