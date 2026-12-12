import { randomUUID } from 'node:crypto'
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import type { Pool } from 'pg'
import sharp from 'sharp'
import { z } from 'zod'

const imageTypes = ['image/png', 'image/jpeg', 'image/webp']
const maxBytes = 8 * 1024 * 1024
const uuid = z.uuid()

async function decodeImage(bytes: Buffer, mediaType: string) {
  const validSignature =
    (mediaType === 'image/png' && bytes.subarray(0, 8).toString('hex') === '89504e470d0a1a0a') ||
    (mediaType === 'image/jpeg' && bytes.subarray(0, 3).toString('hex') === 'ffd8ff') ||
    (mediaType === 'image/webp' && bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP')
  if (!validSignature) return null
  try {
    const image = sharp(bytes, { limitInputPixels: 25_000_000 })
    const metadata = await image.metadata()
    if (mediaType !== 'image/' + metadata.format || (metadata.pages ?? 1) > 1) return null
    // Normalize orientation and strip metadata before sharing the image with teammates.
    return await image.autoOrient().toBuffer()
  } catch {
    return null
  }
}

export function registerProjectImages(
  app: FastifyInstance, database: Pool, origin: string,
  requireSession: (request: FastifyRequest, reply: FastifyReply) => Promise<{ user: { id: string } } | null>,
  readProjectRole: (userId: string, projectId: string) => Promise<'view' | 'edit' | undefined>,
) {
  app.addContentTypeParser(imageTypes, { parseAs: 'buffer' }, (_request, body, done) => done(null, body))

  app.post<{ Params: { projectId: string }; Body: Buffer }>('/projects/:projectId/images', {
    bodyLimit: maxBytes,
    async onRequest(request, reply) {
      if (request.headers.origin && request.headers.origin !== origin) return reply.code(403).send()
      const session = await requireSession(request, reply)
      if (!session) return reply
      const { projectId } = request.params
      const role = uuid.safeParse(projectId).success && await readProjectRole(session.user.id, projectId)
      if (!role) return reply.code(404).send()
      if (role !== 'edit') return reply.code(403).send()
    },
  }, async (request, reply) => {
    const mediaType = request.headers['content-type'] ?? ''
    if (!imageTypes.includes(mediaType) || !Buffer.isBuffer(request.body)) return reply.code(415).send()
    const data = await decodeImage(request.body, mediaType)
    if (!data) return reply.code(400).send({ message: 'Choose a valid still image up to 25 megapixels.' })
    if (data.length > maxBytes) return reply.code(413).send()
    const id = randomUUID()
    const { projectId } = request.params
    await database.query('INSERT INTO project_images (id, project_id, media_type, data) VALUES ($1, $2, $3, $4)',
      [id, projectId, mediaType, data])
    return reply.code(201).send({ src: `/api/projects/${projectId}/images/${id}` })
  })

  app.get<{ Params: { projectId: string; id: string } }>('/projects/:projectId/images/:id', async (request, reply) => {
    const session = await requireSession(request, reply)
    if (!session) return reply
    const { projectId, id } = request.params
    if (!uuid.safeParse(projectId).success || !uuid.safeParse(id).success ||
        !await readProjectRole(session.user.id, projectId)) return reply.code(404).send()
    const { rows: [image] } = await database.query<{ media_type: string; data: Buffer }>(
      'SELECT media_type, data FROM project_images WHERE project_id = $1 AND id = $2', [projectId, id])
    if (!image) return reply.code(404).send()
    return reply.header('X-Content-Type-Options', 'nosniff').header('Cross-Origin-Resource-Policy', 'same-origin')
      .type(image.media_type).send(image.data)
  })
}
