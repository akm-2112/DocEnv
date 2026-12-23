import { randomUUID } from 'node:crypto'
import Fastify, { type FastifyReply, type FastifyRequest } from 'fastify'
import { fromNodeHeaders } from 'better-auth/node'
import { Pool } from 'pg'
import { z } from 'zod'
import { needsMermaidRefresh } from './repository-diagrams.js'
import { registerRepositorySync } from './repository-sync.js'
import { registerSectionUpdates } from './section-updates.js'
import { registerAiPolicy } from './ai-policy.js'
import { aiAccess, personalAccess, registerPersonalTokens } from './personal-tokens.js'
import { registerAuth, type AuthConfig } from './auth.js'
import { registerRevisionRetention } from './revision-retention.js'
import { registerRevisionScheduler } from './revision-scheduler.js'
import { editDocument, transaction } from './revision-storage.js'
import { registerDocumentRevisions } from './document-revisions.js'
import { needsSectionIds, readSections } from './document-sections.js'
import { syncDocument } from './document-collaboration.js'
import { visualLinkHealth } from './visual-link-health.js'
import { searchDocuments } from './document-search.js'
import { documentSchema, serializeDocumentContent } from './document-content.js'
import { canvasCoordinateLimit } from './document-placement.js'
import { changeDrawings, drawingChanges } from './canvas-drawings.js'
import { canvasMoves, canvasPosition, createCanvasCard, moveCanvasObjects, type CanvasObject } from './canvas-objects.js'
import { createDocumentPresence, presenceBody, presenceClientId } from './document-presence.js'
import { registerProjectImages } from './project-images.js'
import { registerProjectInvites } from './project-invites.js'
import { createProjectEvents } from './project-events.js'
import { redeemInvite } from './redeem-invite.js'
import { registerSetup } from './setup.js'

const inviteTokenSchema = z.string().regex(/^[a-zA-Z0-9_-]{43}$/)
const projectIdSchema = z.uuid()
const documentTitleSchema = z.string().trim().min(1).max(120).regex(/^[^\u0000]+$/)
const contentVersionSchema = z.number().int().min(0).max(2_147_483_647)
const generationSchema = z.string().regex(/^[1-9]\d{0,18}$/).default('1')
const documentUpdateSchema = z.base64().min(4)
type DocumentCard = { id: string; title: string }
type CanvasDocumentCard = DocumentCard & CanvasObject & { preview: string | null }
type DocumentParams = { projectId: string; documentId: string }
type CanvasConnection = { id: string; version: string; direction: 'none' | 'forward' | 'reverse' | 'both'; firstId: string; secondId: string; label: string | null }
type ProjectPreview = {
  cards: Pick<CanvasDocumentCard, 'id' | 'x' | 'y'>[]
  connections: Pick<CanvasConnection, 'firstId' | 'secondId'>[]
}
const connectionLabel = z.object({ label: z.string().trim().max(120).regex(/^[^\u0000\r\n]*$/).nullable() })
const viewportDimension = z.number().int().min(1).max(canvasCoordinateLimit * 4)
const documentCreation = z.object({
  viewport: canvasPosition.extend({ width: viewportDimension, height: viewportDimension }).optional(),
})
const projectAccess = `FROM projects p
  JOIN workspace_memberships m ON m.workspace_id = p.workspace_id AND m.user_id = $1
  LEFT JOIN project_access_grants g ON g.project_id = p.id AND g.workspace_id = m.workspace_id AND g.user_id = m.user_id
  WHERE (m.role = 'admin' OR g.role IS NOT NULL)`
const inviteRegistrationSchema = z.object({
  token: inviteTokenSchema,
  name: z.string().trim().min(1).max(120).regex(/^[^\u0000]+$/),
  email: z.string().trim().toLowerCase().pipe(z.email().max(254)),
  password: z.string().min(12).max(128),
})

export function createApp(databaseUrl: string, authConfig: AuthConfig) {
  const app = Fastify({ logger: true })
  const database = new Pool({ connectionString: databaseUrl })
  const canvasEvents = createProjectEvents('canvas')
  const documentEvents = createProjectEvents('document')
  const presence = createDocumentPresence((id, participants) => documentEvents.publish(id, 'presence', participants))

  database.on('error', (error) => {
    app.log.error(error, 'Idle database connection failed')
  })

  app.addHook('preClose', async () => {
    canvasEvents.close()
    documentEvents.close()
    presence.close()
  })
  app.addHook('onClose', async () => {
    await database.end()
  })

  registerSetup(app, database, authConfig.setupOrigin)
  const auth = registerAuth(app, database, authConfig)

  async function requireSession(request: FastifyRequest, reply: FastifyReply) {
    reply.header('Cache-Control', 'no-store')
    if (request.headers.authorization !== undefined) {
      reply.code(403).send({ message: 'This operation requires a browser session' })
      return null
    }
    const session = await auth.api.getSession({ headers: fromNodeHeaders(request.headers) })
    // A cookie may have changed in another tab. This header can only narrow access.
    const expectedUser = request.headers['x-docenv-user']
    if (!session || (expectedUser !== undefined && expectedUser !== session.user.id)) {
      reply.code(401).send({ message: 'Sign in to continue' })
      return null
    }
    return session
  }

  async function requireProjectRead(request: FastifyRequest, reply: FastifyReply, projectId: string) {
    if (request.headers.authorization === undefined) {
      const session = await requireSession(request, reply)
      return session && { user: session.user, grant: null }
    }
    const principal = await personalAccess(database, request, reply)
    if (!principal) return null
    const grant = principal.projects.find(item => item.projectId === projectId.toLowerCase())
    if (!grant) {
      reply.code(404).send({ message: 'Project not found' })
      return null
    }
    return { user: { id: principal.userId }, grant }
  }

  async function findAdminWorkspaces(userId: string) {
    const result = await database.query<{ workspace_id: string }>(
      "SELECT workspace_id FROM workspace_memberships WHERE user_id = $1 AND role = 'admin'",
      [userId],
    )
    return result.rows
  }

  async function requireAdminWorkspace(request: FastifyRequest, reply: FastifyReply) {
    const session = await requireSession(request, reply)
    if (!session) return
    const workspaces = await findAdminWorkspaces(session.user.id)
    if (workspaces.length !== 1) {
      reply.code(403).send({ message: 'Workspace admin access is required' })
      return
    }
    return { workspaceId: workspaces[0].workspace_id, userId: session.user.id }
  }

  registerPersonalTokens(app, database, authConfig.origin, projectAccess, requireSession)
  registerAiPolicy(app, database, authConfig.origin, requireAdminWorkspace)

  app.get('/ready', async (_request, reply) => {
    try {
      await database.query('SELECT 1 FROM repository_sources LIMIT 0')
      return { status: 'ready' }
    } catch {
      return reply.code(503).send({ status: 'unavailable' })
    }
  })

  app.get('/health', async () => {
    return { status: 'ok' }
  })

  app.get('/projects', async (request, reply) => {
    try {
      if (request.headers.authorization !== undefined) {
        const principal = await personalAccess(database, request, reply)
        if (!principal) return reply
        return { projects: principal.projects.map(grant => ({
          id: grant.projectId, name: grant.name, aiAccess: aiAccess(grant),
        })) }
      }
      const session = await requireSession(request, reply)
      if (!session) return reply
      const result = await database.query<{ id: string; name: string; canManageInvites: boolean; canEdit: boolean; preview: ProjectPreview }>(
        `SELECT p.id, p.name, (m.role = 'admin') AS "canManageInvites", COALESCE(g.role = 'edit', false) AS "canEdit",
           json_build_object(
             'cards', COALESCE((SELECT json_agg(json_build_object('id', d.id, 'x', o.x, 'y', o.y)
                                               ORDER BY d.created_at, d.id)
                                FROM documents d JOIN canvas_objects o ON o.project_id = d.project_id AND o.document_id = d.id
                                WHERE d.project_id = p.id), '[]'::json),
             'connections', COALESCE((SELECT json_agg(json_build_object('firstId', first_id, 'secondId', second_id)
                                                     ORDER BY first_id, second_id)
                                      FROM canvas_connections WHERE project_id = p.id), '[]'::json)
           ) AS preview
         ${projectAccess} ORDER BY p.name, p.id`,
        [session.user.id],
      )
      const workspaces = await findAdminWorkspaces(session.user.id)
      const isWorkspaceAdmin = workspaces.length === 1
      return { projects: result.rows, canCreateProject: isWorkspaceAdmin, canInviteToProjects: isWorkspaceAdmin }
    } catch (error) {
      request.log.error(error, 'Could not list projects')
      return reply.code(500).send({ message: 'Could not list projects' })
    }
  })

  app.get<{ Params: { projectId: string } }>('/projects/:projectId', async (request, reply) => {
    try {
      const session = await requireProjectRead(request, reply, request.params.projectId)
      if (!session) return reply

      const { projectId } = request.params
      if (!projectIdSchema.safeParse(projectId).success) {
        return reply.code(404).send({ message: 'Project not found' })
      }
      const grant = session.grant
      if (grant) {
        const documents = await database.query(
          'SELECT id, title, CASE WHEN EXISTS (SELECT 1 FROM repository_sources WHERE document_id = documents.id) THEN \'read-only\' ELSE ai_policy END AS ai_policy FROM documents WHERE project_id = $1 ORDER BY created_at, id', [projectId],
        )
        return {
          id: grant.projectId, name: grant.name, aiAccess: aiAccess(grant),
          documents: documents.rows.map(doc => ({ id: doc.id, title: doc.title, aiAccess: aiAccess(grant, doc.ai_policy) })),
        }
      }
      const result = await database.query<{ id: string; name: string; role: 'view' | 'edit'; documents: CanvasDocumentCard[]; connections: CanvasConnection[] }>(
        `SELECT p.id, p.name, COALESCE(g.role, 'view') AS role,
           COALESCE((SELECT json_agg(json_build_object('id', d.id, 'title', d.title, 'preview', d.content_preview, 'x', o.x, 'y', o.y,
                       'kind', o.kind, 'version', o.version, 'width', o.width, 'height', o.height, 'style', o.style, 'zIndex', o.z_index,
                       'repository', (SELECT json_build_object('path', s.path, 'state', s.state,
                         'pending', s.git_hash IS DISTINCT FROM s.published_hash) FROM repository_sources s WHERE s.document_id = d.id))
                                    ORDER BY d.created_at, d.id)
                     FROM documents d JOIN canvas_objects o ON o.project_id = d.project_id AND o.document_id = d.id
                     WHERE d.project_id = p.id), '[]'::json) AS documents,
           COALESCE((SELECT json_agg(json_build_object('id', id, 'kind', kind, 'version', version,
                       'x', x, 'y', y, 'width', width, 'height', height, 'label', label, 'style', style, 'zIndex', z_index)
                       ORDER BY z_index, id) FROM canvas_objects
                     WHERE project_id = p.id AND kind IN ('rectangle','ellipse','text')), '[]'::json) AS drawings,
           COALESCE((SELECT json_agg(json_build_object('firstId', first_id, 'secondId', second_id, 'label', label,
                       'id', id, 'version', version, 'direction', direction)
                                    ORDER BY first_id, second_id)
                     FROM canvas_connections WHERE project_id = p.id), '[]'::json) AS connections
         ${projectAccess} AND p.id = $2`,
        [session.user.id, projectId],
      )
      const project = result.rows[0]
      if (!project) return reply.code(404).send({ message: 'Project not found' })
      return project
    } catch (error) {
      request.log.error(error, 'Could not open project')
      return reply.code(500).send({ message: 'Could not open project' })
    }
  })

  async function readProjectRole(userId: string, projectId: string) {
    const access = await database.query<{ role: 'view' | 'edit' }>(
      `SELECT COALESCE(g.role, 'view') AS role ${projectAccess} AND p.id = $2`,
      [userId, projectId],
    )
    return access.rows[0]?.role
  }

  app.get<{ Params: { projectId: string } }>('/projects/:projectId/visual-links', async (request, reply) => {
    const session = await requireSession(request, reply)
    if (!session) return reply
    const { projectId } = request.params
    const role = projectIdSchema.safeParse(projectId).success && await readProjectRole(session.user.id, projectId)
    if (!role) return reply.code(404).send({ message: 'Project not found' })
    if (role !== 'edit') return reply.code(403).send({ message: 'Edit access is required' })
    reply.header('Cache-Control', 'no-store')
    return visualLinkHealth(database, projectId)
  })

  app.post<{ Params: { projectId: string } }>('/projects/:projectId/search', async (request, reply) => {
    const session = await requireProjectRead(request, reply, request.params.projectId)
    if (!session) return reply
    const { projectId } = request.params
    if (!projectIdSchema.safeParse(projectId).success || !await readProjectRole(session.user.id, projectId)) {
      return reply.code(404).send({ message: 'Project not found' })
    }
    const search = z.object({ query: z.string().trim().min(1).max(120).regex(/^[^\u0000]+$/) }).safeParse(request.body)
    if (!search.success) return reply.code(400).send({ message: 'Enter a search term of up to 120 characters.' })
    return searchDocuments(database, projectId, search.data.query.replace(/\s+/g, ' '))
  })

  app.get<{ Params: { projectId: string } }>('/projects/:projectId/events', async (request, reply) => {
    try {
      if (request.headers.origin && request.headers.origin !== authConfig.origin) {
        return reply.code(403).send({ message: 'Origin is not allowed' })
      }
      const session = await requireSession(request, reply)
      if (!session) return reply
      const { projectId } = request.params
      if (!projectIdSchema.safeParse(projectId).success || !await readProjectRole(session.user.id, projectId)) {
        return reply.code(404).send({ message: 'Project not found' })
      }
      if (reply.raw.destroyed) return reply

      reply.hijack()
      reply.raw.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-store, no-transform',
        'X-Accel-Buffering': 'no',
      })
      reply.raw.flushHeaders()
      canvasEvents.subscribe(projectId, reply.raw, async () => {
        const current = await auth.api.getSession({ headers: fromNodeHeaders(request.headers) })
        return !!current && !!await readProjectRole(current.user.id, projectId)
      })
    } catch (error) {
      request.log.error(error, 'Could not open canvas update stream')
      if (reply.sent) return reply.raw.end()
      return reply.code(500).send({ message: 'Could not open canvas update stream' })
    }
  })

  async function documentWriteUnavailable(userId: string, projectId: string, reply: FastifyReply) {
    if (await readProjectRole(userId, projectId) === 'view') return reply.code(403).send({ message: 'Edit access is required' })
    return reply.code(404).send({ message: 'Project or document not found' })
  }

  // Keep the single-card URL and share validation and atomicity with batch moves.
  for (const path of ['/projects/:projectId/documents/:documentId/position', '/projects/:projectId/canvas/positions', '/projects/:projectId/canvas/drawings']) {
    app.put<{ Params: { projectId: string; documentId?: string } }>(path, async (request, reply) => {
      if (request.headers.origin && request.headers.origin !== authConfig.origin) {
        return reply.code(403).send({ message: 'Origin is not allowed' })
      }
      const session = await requireSession(request, reply)
      if (!session) return reply
      const { projectId, documentId } = request.params
      if (!projectIdSchema.safeParse(projectId).success) return reply.code(404).send()
      const updates = path.endsWith('/drawings')
        ? drawingChanges.safeParse(request.body)
        : canvasMoves.safeParse(documentId ? [{ ...(request.body as object), id: documentId }] : request.body)
      if (!updates.success) return reply.code(400).send({ message: 'Invalid canvas changes' })
      const status = await transaction(database, async client => {
        const grant = await client.query(
          `SELECT 1 FROM project_access_grants g JOIN workspace_memberships m USING (workspace_id, user_id)
           WHERE g.user_id = $1 AND g.project_id = $2 AND g.role = 'edit' FOR SHARE`,
          [session.user.id, projectId])
        if (!grant.rowCount) return 403
        const changes = updates.data
        return 'drawing' in changes[0]
          ? changeDrawings(client, projectId, changes as z.infer<typeof drawingChanges>)
          : moveCanvasObjects(client, projectId, changes as z.infer<typeof canvasMoves>)
      })
      if (status === 400) return reply.code(400).send({ message: 'Invalid canvas dimensions' })
      if (status === 403) return documentWriteUnavailable(session.user.id, projectId, reply)
      if (status === 404) return reply.code(404).send({ message: 'Canvas object not found' })
      if (status === 409) return reply.code(409).send({ message: 'Canvas object changed. Refresh and retry.' })
      canvasEvents.publish(projectId)
      if (request.headers.prefer === 'return=representation') return { versions: status }
      return reply.code(204).send()
    })
  }

  app.route<{ Params: { projectId: string; firstId: string; secondId: string }; Body: unknown }>({
    method: ['PUT', 'DELETE', 'PATCH'],
    url: '/projects/:projectId/connections/:firstId/:secondId',
    async handler(request, reply) {
      try {
        if (request.headers.origin && request.headers.origin !== authConfig.origin) {
          return reply.code(403).send({ message: 'Origin is not allowed' })
        }
        const session = await requireSession(request, reply)
        if (!session) return reply
        const { projectId, firstId, secondId } = request.params
        if (![projectId, firstId, secondId].every((value) => projectIdSchema.safeParse(value).success)) {
          return reply.code(404).send({ message: 'Project or document not found' })
        }
        if (firstId.toLowerCase() === secondId.toLowerCase()) {
          return reply.code(400).send({ message: 'Choose two different documents' })
        }

        const version = z.object({ version: z.uuid() }).safeParse(request.query)
        if (request.method !== 'PUT' && !version.success) {
          return reply.code(400).send({ message: 'Connection version required' })
        }
        const keyMatch = `(connection.project_id, connection.first_id, connection.second_id) =
                          (eligible.project_id, eligible.first_id, eligible.second_id) AND connection.version = $5`
        const parameters = [session.user.id, projectId, firstId, secondId]
        if (request.method !== 'PUT' && version.success) parameters.push(version.data.version)
        let change: string
        if (request.method === 'PATCH') {
          const body = connectionLabel.safeParse(request.body)
          if (!body.success) {
            return reply.code(400).send({ message: 'Enter a single-line label of up to 120 characters' })
          }
          parameters.push(body.data.label || '')
          change = `UPDATE canvas_connections AS connection SET label = NULLIF($6::text, ''), version = gen_random_uuid()
                    FROM eligible WHERE ${keyMatch}`
        } else if (request.method === 'PUT') {
          const body = connectionLabel.partial().safeParse(request.body ?? {})
          if (!body.success) return reply.code(400).send({ message: 'Invalid connection label' })
          parameters.push(body.data.label || '')
          change = `INSERT INTO canvas_connections (project_id, first_id, second_id, label)
                    SELECT project_id, first_id, second_id, NULLIF($5::text, '') FROM eligible ON CONFLICT DO NOTHING`
        } else {
          change = `DELETE FROM canvas_connections AS connection USING eligible WHERE ${keyMatch}`
        }
        const result = await database.query<{ allowed: boolean; version: string | null }>(
          `WITH eligible AS (
             SELECT p.id AS project_id, LEAST($3::uuid, $4::uuid) AS first_id, GREATEST($3::uuid, $4::uuid) AS second_id
             ${projectAccess} AND p.id = $2 AND g.role = 'edit'
             AND (SELECT count(*) FROM documents WHERE project_id = p.id AND id IN ($3, $4)) = 2
           ), changed AS (${change} RETURNING version)
           SELECT EXISTS (SELECT 1 FROM eligible) AS allowed,
                  (SELECT version FROM changed) AS version`,
          parameters,
        )
        if (!result.rows[0].allowed) return await documentWriteUnavailable(session.user.id, projectId, reply)
        if (!result.rows[0].version) {
          if (request.method === 'PUT' && request.headers.prefer !== 'return=representation') return reply.code(204).send()
          return reply.code(409).send({ message: 'Connection changed. Refresh and retry.' })
        }
        canvasEvents.publish(projectId)
        if (request.headers.prefer === 'return=representation') return { version: result.rows[0].version }
        return reply.code(204).send()
      } catch (error) {
        request.log.error(error, 'Could not update canvas connection')
        return reply.code(500).send({ message: 'Could not update canvas connection' })
      }
    },
  })

  app.post<{ Params: { projectId: string }; Body: unknown }>('/projects/:projectId/documents', async (request, reply) => {
    try {
      if (request.headers.origin && request.headers.origin !== authConfig.origin) {
        return reply.code(403).send({ message: 'Origin is not allowed' })
      }
      const session = await requireSession(request, reply)
      if (!session) return reply
      const { projectId } = request.params
      if (!projectIdSchema.safeParse(projectId).success) return reply.code(404).send({ message: 'Project not found' })

      const creation = documentCreation.safeParse(request.body ?? {})
      if (!creation.success) return reply.code(400).send({ message: 'Invalid canvas viewport' })

      const client = await database.connect()
      let card: CanvasDocumentCard | undefined
      try {
        await client.query('BEGIN')
        // Serialize placement for simultaneous creates in the same project.
        const access = await client.query(
          `SELECT p.id ${projectAccess} AND p.id = $2 AND g.role = 'edit' FOR UPDATE OF p`,
          [session.user.id, projectId],
        )
        if (access.rowCount) {
          card = await createCanvasCard(client, projectId, randomUUID(), creation.data.viewport)
          if (!card) {
            await client.query('ROLLBACK')
            return reply.code(409).send({ message: 'No room for a new card on this canvas' })
          }
        }
        await client.query('COMMIT')
      } catch (error) {
        await client.query('ROLLBACK')
        throw error
      } finally {
        client.release()
      }
      if (!card) return await documentWriteUnavailable(session.user.id, projectId, reply)
      canvasEvents.publish(projectId)
      return reply.code(201).send(card)
    } catch (error) {
      request.log.error(error, 'Could not create document')
      return reply.code(500).send({ message: 'Could not create document' })
    }
  })

  app.patch<{ Params: DocumentParams; Body: { title?: unknown; previousTitle?: unknown; generation?: unknown } | null }>(
    '/projects/:projectId/documents/:documentId', async (request, reply) => {
      try {
        if (request.headers.origin && request.headers.origin !== authConfig.origin) {
          return reply.code(403).send({ message: 'Origin is not allowed' })
        }
        const session = await requireSession(request, reply)
        if (!session) return reply
        const { projectId, documentId } = request.params
        if (!projectIdSchema.safeParse(projectId).success || !projectIdSchema.safeParse(documentId).success) {
          return reply.code(404).send({ message: 'Project or document not found' })
        }
        const title = documentTitleSchema.safeParse(request.body?.title)
        if (!title.success) return reply.code(400).send({ message: 'Enter a title of 1–120 characters' })
        const generation = generationSchema.safeParse(request.body?.generation)
        if (!generation.success) return reply.code(400).send({ message: 'Invalid generation' })
        const previousTitle = documentTitleSchema.optional().safeParse(request.body?.previousTitle)
        if (!previousTitle.success) return reply.code(400).send({ message: 'Invalid previous title' })

        const saved = await editDocument<DocumentCard>(
          database, projectAccess, session.user.id, projectId, documentId,
          `UPDATE documents SET title = $2 WHERE id = $1 AND collaboration_generation::text = $4
           AND ($3::text IS NULL OR title = $3 OR title = $2)
           RETURNING id, title, live_version`,
          [title.data, previousTitle.data ?? null, generation.data],
        )
        if (saved === 'repository') return reply.code(403).send({ message: 'Edit this document in Git.' })
        if (!saved) {
          const { rows: [current] } = await database.query<{ title: string; generation: string }>(
            `SELECT title, collaboration_generation AS generation FROM documents WHERE project_id = $2 AND id = $3
             AND EXISTS (SELECT 1 ${projectAccess} AND p.id = $2 AND g.role = 'edit')`,
            [session.user.id, projectId, documentId],
          )
          if (current && current.generation !== generation.data) return reply.code(409).send({ restored: true, title: current.title })
          if (current) return reply.code(409).send({ message: 'The title changed while you were editing', title: current.title })
          return await documentWriteUnavailable(session.user.id, projectId, reply)
        }
        canvasEvents.publish(projectId)
        documentEvents.publish(documentId)
        return saved
      } catch (error) {
        request.log.error({ code: (error as { code?: unknown })?.code }, 'Could not rename document')
        return reply.code(500).send({ message: 'Could not rename document' })
      }
    },
  )

  app.get<{ Params: { projectId: string, repositoryId: string } }>(
    '/projects/:projectId/repositories/:repositoryId/sources',
    async (request, reply) => {
      const { projectId, repositoryId } = request.params
      const principal = await personalAccess(database, request, reply)
      if (!principal) return reply
      if (!principal.projects.some(item => item.projectId === projectId.toLowerCase()) ||
          !z.uuid().safeParse(repositoryId).success) {
        return reply.code(404).send({ message: 'Repository not found' })
      }
      const result = await database.query(
        `SELECT path, published_hash AS "publishedHash", git_hash AS "gitHash", s.state,
                ${needsMermaidRefresh} AS refresh
         FROM repository_sources s JOIN documents d ON d.id = s.document_id
         WHERE s.project_id = $1 AND s.repository_id = $2 ORDER BY path`,
        [projectId, repositoryId],
      )
      return { sources: result.rows.map(({ refresh, ...row }) => refresh ? { ...row, refresh } : row) }
    },
  )

  app.get<{ Params: DocumentParams }>('/projects/:projectId/documents/:documentId/related', async (request, reply) => {
    const { projectId, documentId } = request.params
    const session = await requireProjectRead(request, reply, projectId)
    if (!session) return reply
    if (!projectIdSchema.safeParse(projectId).success || !projectIdSchema.safeParse(documentId).success) {
      return reply.code(404).send({ message: 'Project or document not found' })
    }
    // Fetch only direct neighbors. The client decides which content to read.
    const { rows } = await database.query(
      `SELECT COALESCE((
         SELECT json_agg(json_build_object('id', n.id, 'title', n.title, 'label', c.label) ORDER BY n.title, n.id)
         FROM canvas_connections c JOIN documents n ON n.project_id = c.project_id
           AND n.id = CASE WHEN c.first_id = d.id THEN c.second_id ELSE c.first_id END
         WHERE c.project_id = d.project_id AND d.id IN (c.first_id, c.second_id)
       ), '[]'::json) AS documents
       FROM documents d WHERE d.project_id = $2 AND d.id = $3
         AND EXISTS (SELECT 1 ${projectAccess} AND p.id = $2)`,
      [session.user.id, projectId, documentId],
    )
    if (!rows[0]) return reply.code(404).send({ message: 'Project or document not found' })
    return rows[0]
  })

  for (const path of ['outline', 'sections/:sectionId', 'passage']) {
    app.get<{ Params: DocumentParams & { sectionId?: string } }>(
      '/projects/:projectId/documents/:documentId/' + path, async (request, reply) => {
        const session = await requireProjectRead(request, reply, request.params.projectId)
        if (!session) return reply
        const { projectId, documentId, sectionId } = request.params
        const missing = { message: 'Document or section not found. Refresh the outline.' }
        if (![projectId, documentId].every(id => projectIdSchema.safeParse(id).success) ||
            (sectionId !== undefined && !z.uuid().safeParse(sectionId).success)) {
          return reply.code(404).send(missing)
        }
        // Normal reads only need the saved projection. Take a write lock
        // through the sync path only for legacy headings that still need IDs.
        const { rows: [saved] } = await database.query<{ content: unknown; liveVersion: string }>(
          `SELECT d.content, d.live_version AS "liveVersion" FROM documents d
           WHERE d.project_id = $2 AND d.id = $3 AND EXISTS (SELECT 1 ${projectAccess} AND p.id = $2)`,
          [session.user.id, projectId, documentId],
        )
        if (!saved) return reply.code(404).send(missing)
        let version = saved
        if (needsSectionIds(saved.content)) {
          const result = await syncDocument(database, projectAccess, session.user.id, projectId, documentId)
          if (result.status !== 'ready') return reply.code(404).send(missing)
          version = result
        }
        if (path === 'passage') {
          const query = z.object({
            from: z.coerce.number().int().positive(),
            to: z.coerce.number().int().positive(),
            liveVersion: z.string().regex(/^\d{1,19}$/).optional(),
          }).safeParse(request.query)
          if (!query.success) return reply.code(400).send({ message: 'Invalid passage range' })
          const { from, to, liveVersion } = query.data
          if (liveVersion !== undefined && liveVersion !== version.liveVersion) {
            return reply.code(409).send({ message: 'Select the passage again.' })
          }
          const doc = documentSchema.nodeFromJSON(version.content)
          if (to <= from || to > doc.content.size || to - from > 16000) {
            return reply.code(400).send({ message: 'Invalid passage range' })
          }
          const text = doc.textBetween(from, to, '\n', '\n')
          if (!text.trim() || /[\uD800-\uDFFF]/u.test(text)) {
            return reply.code(400).send({ message: 'Select complete text.' })
          }
          let sectionId: string | null = null
          doc.nodesBetween(0, from, (node) => {
            if (node.type.name === 'heading') sectionId = node.attrs.sectionId
          })
          reply.header('Cache-Control', 'no-store')
          return { projectId, documentId, sectionId, liveVersion: version.liveVersion, from, to, text }
        }
        const sections = readSections(version.content, sectionId)
        if (!sections) return reply.code(404).send(missing)
        return { documentId, liveVersion: version.liveVersion, ...sections }
      },
    )
  }

  app.get<{ Params: DocumentParams }>('/projects/:projectId/documents/:documentId/content', async (request, reply) => {
    try {
      const session = await requireProjectRead(request, reply, request.params.projectId)
      if (!session) return reply
      const { projectId, documentId } = request.params
      if (!projectIdSchema.safeParse(projectId).success || !projectIdSchema.safeParse(documentId).success) {
        return reply.code(404).send({ message: 'Project or document not found' })
      }

      const result = await database.query<{ content: unknown; version: number }>(
        `SELECT d.content, d.content_version AS version FROM documents d
         WHERE d.project_id = $2 AND d.id = $3
         AND EXISTS (SELECT 1 ${projectAccess} AND p.id = $2)`,
        [session.user.id, projectId, documentId],
      )
      if (!result.rows[0]) return reply.code(404).send({ message: 'Project or document not found' })
      return result.rows[0]
    } catch (error) {
      request.log.error(error, 'Could not open document content')
      return reply.code(500).send({ message: 'Could not open document content' })
    }
  })

  app.put<{ Params: DocumentParams; Body: { content?: unknown; version?: unknown } | null }>(
    '/projects/:projectId/documents/:documentId/content', async (request, reply) => {
      try {
        if (request.headers.origin && request.headers.origin !== authConfig.origin) {
          return reply.code(403).send({ message: 'Origin is not allowed' })
        }
        const session = await requireSession(request, reply)
        if (!session) return reply
        const { projectId, documentId } = request.params
        if (!projectIdSchema.safeParse(projectId).success || !projectIdSchema.safeParse(documentId).success) {
          return reply.code(404).send({ message: 'Project or document not found' })
        }
        const version = contentVersionSchema.safeParse(request.body?.version)
        const content = serializeDocumentContent(request.body?.content)
        if (!version.success || content === null) return reply.code(400).send({ message: 'Invalid document content or version' })

        const saved = await editDocument<{ version: number }>(
          database, projectAccess, session.user.id, projectId, documentId,
          `UPDATE documents SET content = $2::jsonb,
             content_version = CASE WHEN content = $2::jsonb THEN content_version ELSE content_version + 1 END
           WHERE id = $1 AND ((collaboration_state IS NULL AND content_version = $3) OR content = $2::jsonb)
           RETURNING content_version AS version, live_version`,
          [content, version.data],
        )
        if (saved === 'repository') return reply.code(403).send({ message: 'Edit this document in Git.' })
        if (saved) {
          canvasEvents.publish(projectId)
          return saved
        }

        const current = await database.query(
          `SELECT 1 FROM documents d WHERE d.project_id = $2 AND d.id = $3
           AND EXISTS (SELECT 1 ${projectAccess} AND p.id = $2 AND g.role = 'edit')`,
          [session.user.id, projectId, documentId],
        )
        if (current.rowCount) return reply.code(409).send({ message: 'Someone saved a newer version' })
        return await documentWriteUnavailable(session.user.id, projectId, reply)
      } catch (error) {
        request.log.error({ code: (error as { code?: unknown })?.code }, 'Could not save document content')
        return reply.code(500).send({ message: 'Could not save document content' })
      }
    },
  )

  app.route<{ Params: DocumentParams; Body: { update?: unknown; generation?: unknown; visualsOnly?: boolean } | null }>({
    method: ['GET', 'POST'],
    url: '/projects/:projectId/documents/:documentId/collaboration',
    async handler(request, reply) {
      try {
        if (request.headers.origin && request.headers.origin !== authConfig.origin) {
          return reply.code(403).send({ message: 'Origin is not allowed' })
        }
        const session = await requireSession(request, reply)
        if (!session) return reply
        const { projectId, documentId } = request.params
        if (![projectId, documentId].every((id) => projectIdSchema.safeParse(id).success)) {
          return reply.code(404).send({ message: 'Project or document not found' })
        }

        if (request.headers['x-docenv-recover'] && await readDocumentRole(session.user.id, projectId, documentId) !== 'edit') {
          return reply.code(404).send({ message: 'Document unavailable for recovery' })
        }
        let update: Buffer | undefined
        if (request.method === 'POST') {
          const parsed = documentUpdateSchema.safeParse(request.body?.update)
          if (!parsed.success) return reply.code(400).send({ message: 'Invalid document update' })
          update = Buffer.from(parsed.data, 'base64')
        }
        const generation = generationSchema.safeParse(request.body?.generation)
        if (!generation.success) return reply.code(400).send({ message: 'Invalid generation' })
        const result = await syncDocument(database, projectAccess, session.user.id, projectId, documentId, update, generation.data, request.body?.visualsOnly === true)
        if (result.status === 'restored') return reply.code(409).send({ restored: true })
        if (result.status === 'unavailable') return reply.code(404).send({ message: 'Project or document not found' })
        if (result.status === 'forbidden') return reply.code(403).send({ message: 'Edit access is required' })
        if (result.status === 'invalid') return reply.code(400).send({ message: 'Invalid document update' })
        if (result.status !== 'ready') return reply.code(500).send({ message: 'Could not sync document' })
        if (!update) return {
          state: result.state.toString('base64'), generation: result.generation, liveVersion: result.liveVersion, title: result.title,
        }
        documentEvents.publish(documentId)
        if (request.body?.visualsOnly === true) canvasEvents.publish(projectId, 'visuals')
        if (result.previewChanged) canvasEvents.publish(projectId)
        return reply.code(204).send()
      } catch (error) {
        request.log.error({ code: (error as { code?: unknown })?.code }, 'Could not sync document')
        return reply.code(500).send({ message: 'Could not sync document' })
      }
    },
  })

  async function readDocumentRole(userId: string, projectId: string, documentId: string) {
    const result = await database.query<{ role: 'view' | 'edit' }>(
      `SELECT COALESCE(g.role, 'view') AS role ${projectAccess} AND p.id = $2
       AND EXISTS (SELECT 1 FROM documents WHERE project_id = p.id AND id = $3)`,
      [userId, projectId, documentId],
    )
    return result.rows[0]?.role
  }

  app.get<{ Params: DocumentParams }>('/projects/:projectId/documents/:documentId/collaboration/events', async (request, reply) => {
    try {
      if (request.headers.origin && request.headers.origin !== authConfig.origin) {
        return reply.code(403).send({ message: 'Origin is not allowed' })
      }
      const session = await requireSession(request, reply)
      if (!session) return reply
      const { projectId, documentId } = request.params
      if (![projectId, documentId].every((id) => projectIdSchema.safeParse(id).success) ||
          !await readDocumentRole(session.user.id, projectId, documentId)) {
        return reply.code(404).send({ message: 'Project or document not found' })
      }
      if (reply.raw.destroyed) return reply

      reply.hijack()
      reply.raw.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-store, no-transform',
        'X-Accel-Buffering': 'no',
      })
      reply.raw.flushHeaders()
      documentEvents.subscribe(documentId, reply.raw, async () => {
        const current = await auth.api.getSession({ headers: fromNodeHeaders(request.headers) })
        return !!current && !!await readDocumentRole(current.user.id, projectId, documentId)
      }, presence.list(documentId.toLowerCase()))
    } catch (error) {
      request.log.error(error, 'Could not open document update stream')
      if (reply.sent) return reply.raw.end()
      return reply.code(500).send({ message: 'Could not open document update stream' })
    }
  })

  app.route<{ Params: DocumentParams & { clientId: string } }>({
    method: ['PUT', 'DELETE', 'PATCH'],
    url: '/projects/:projectId/documents/:documentId/collaboration/presence/:clientId',
    bodyLimit: 2_048,
    async handler(request, reply) {
      try {
        if (request.headers.origin && request.headers.origin !== authConfig.origin) {
          return reply.code(403).send({ message: 'Origin is not allowed' })
        }
        const session = await requireSession(request, reply)
        if (!session) return reply
        const { projectId, documentId } = request.params
        const clientId = presenceClientId.safeParse(request.params.clientId)
        if (!clientId.success) return reply.code(400).send({ message: 'Invalid presence client' })
        if (![projectId, documentId].every((id) => projectIdSchema.safeParse(id).success)) {
          return reply.code(404).send({ message: 'Project or document not found' })
        }
        const role = await readDocumentRole(session.user.id, projectId, documentId)
        if (!role) return reply.code(404).send({ message: 'Project or document not found' })

        const key = documentId.toLowerCase()
        if (request.method === 'DELETE') {
          presence.leave(key, clientId.data, session.session.id)
        } else {
          const body = presenceBody.safeParse(request.body)
          if (!body.success) return reply.code(400).send({ message: 'Invalid presence state' })
          const cursor = role === 'edit' ? body.data.cursor : null
          if (!presence.update(key, clientId.data, session.session.id, session.user.name, cursor)) {
            return reply.code(409).send({ message: 'Presence client is already in use' })
          }
        }
        return reply.code(204).send()
      } catch (error) {
        request.log.error(error, 'Could not update document presence')
        return reply.code(500).send({ message: 'Could not update document presence' })
      }
    },
  })

  app.post<{ Body: { name?: unknown } | null }>('/projects', async (request, reply) => {
    try {
      if (request.headers.origin && request.headers.origin !== authConfig.origin) {
        return reply.code(403).send({ message: 'Origin is not allowed' })
      }
      const admin = await requireAdminWorkspace(request, reply)
      if (!admin) return reply
      const rawName = request.body?.name
      const name = typeof rawName === 'string' ? rawName.trim() : ''
      if (!name) {
        return reply.code(400).send({ message: 'Project name is required' })
      }
      const result = await database.query<{ id: string; name: string }>(
        `WITH created AS (
           INSERT INTO projects (id, name, workspace_id) VALUES ($1, $2, $3) RETURNING id, name, workspace_id
         ), creator_grant AS (
           INSERT INTO project_access_grants (project_id, workspace_id, user_id, role)
           SELECT id, workspace_id, $4, 'edit' FROM created RETURNING project_id
         )
         SELECT created.id, created.name FROM created JOIN creator_grant ON creator_grant.project_id = created.id`,
        [randomUUID(), name, admin.workspaceId, admin.userId],
      )
      return reply.code(201).send(result.rows[0])
    } catch (error) {
      request.log.error(error, 'Could not save project')
      return reply.code(500).send({ message: 'Could not save project' })
    }
  })

  registerRevisionScheduler(app, database)
  registerRevisionRetention(app, database, authConfig.origin, requireAdminWorkspace)
  function notifyDocumentChange(projectId: string, documentId: string) {
    documentEvents.publish(documentId)
    canvasEvents.publish(projectId, 'visuals')
    canvasEvents.publish(projectId)
  }
  registerRepositorySync(app, database, authConfig.origin, notifyDocumentChange)
  registerSectionUpdates(app, database, authConfig.origin, notifyDocumentChange)
  registerDocumentRevisions(app, database, authConfig.origin, projectAccess, requireSession, notifyDocumentChange)
  registerProjectImages(app, database, authConfig.origin, requireSession, readProjectRole)
  registerProjectInvites(app, database, authConfig.origin, requireAdminWorkspace)

  app.post<{ Body: { token?: unknown } | null }>('/invites/redeem', async (request, reply) => {
    try {
      if (request.headers.origin && request.headers.origin !== authConfig.origin) {
        return reply.code(403).send({ message: 'Origin is not allowed' })
      }
      const session = await requireSession(request, reply)
      if (!session) return reply

      const token = inviteTokenSchema.safeParse(request.body?.token)
      if (!token.success) {
        return reply.code(400).send({ message: 'Invalid invite link' })
      }

      const result = await redeemInvite(database, token.data, session.user.id)
      if (result.status !== 'accepted') return reply.code(404).send({ message: 'This invite is no longer available' })
      return { projectId: result.projectId, role: result.role }
    } catch (error) {
      request.log.error({ code: (error as { code?: unknown })?.code }, 'Could not accept invite')
      return reply.code(500).send({ message: 'Could not accept invite' })
    }
  })

  app.post('/invites/register', async (request, reply) => {
    reply.header('Cache-Control', 'no-store')
    try {
      if (request.headers.origin && request.headers.origin !== authConfig.origin) {
        return reply.code(403).send({ message: 'Origin is not allowed' })
      }

      const registration = inviteRegistrationSchema.safeParse(request.body)
      if (!registration.success) {
        return reply.code(400).send({ message: 'Enter a valid invite, name, email, and password (12–128 characters).' })
      }

      const { token, ...details } = registration.data
      const result = await redeemInvite(database, token, details)
      if (result.status === 'accepted') {
        return reply.code(201).send({ projectId: result.projectId, role: result.role })
      }
      if (result.status === 'email-in-use') {
        return reply.code(409).send({ message: 'Sign in with your existing account to accept the invite.' })
      }
      return reply.code(404).send({ message: 'This invite is no longer available' })
    } catch (error) {
      request.log.error({ code: (error as { code?: unknown })?.code }, 'Could not register invited account')
      return reply.code(500).send({ message: 'Could not create account' })
    }
  })

  return app
}
