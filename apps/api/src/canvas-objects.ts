import type { PoolClient } from 'pg'
import { z } from 'zod'
import { canvasCoordinateLimit, findDocumentPosition, type CreationViewport } from './document-placement.js'

const coordinate = z.number().int().min(-canvasCoordinateLimit).max(canvasCoordinateLimit)
export const canvasPosition = z.object({ x: coordinate, y: coordinate })
export const objectMove = canvasPosition.extend({ id: z.uuid().toLowerCase(), version: z.uuid() })
export const maxFrameSize = 20_000
export const layer = z.number().int().min(-2147483646).max(2147483646)
// Space between items, so one can move between two others on its own.
const layerGap = 1024
// Omit both dimensions to move only. A null pair restores content-sized cards.
// Omit frameId or zIndex to keep an object in its current frame or layer.
const change = objectMove.extend({
  width: z.number().int().min(32).max(maxFrameSize).nullable().optional(),
  height: z.number().int().min(32).max(maxFrameSize).nullable().optional(),
  frameId: z.uuid().toLowerCase().nullable().optional(),
  zIndex: layer.optional(),
}).refine(({ width, height }) => typeof width === typeof height)
export const canvasMoves = z.array(change).min(1).max(1000)
  .refine(moves => new Set(moves.map(move => move.id)).size === moves.length)

export type CanvasObject = z.infer<typeof objectMove> & {
  kind: 'document' | 'rectangle' | 'ellipse' | 'text' | 'frame'
  width: number | null
  height: number | null
  zIndex: number
  frameId: string | null
  style: Record<string, unknown>
}

const defaultViewport: CreationViewport = { x: 0, y: 0, width: 1200, height: 800 }

// The caller owns the project transaction, including the document insert.
export async function createCanvasCard(client: PoolClient, projectId: string, id: string,
  { viewport, position }: { viewport?: CreationViewport; position?: { x: number; y: number } } = {}) {
  const { rows } = await client.query(
    'SELECT id, kind, x, y, width, height, z_index FROM canvas_objects WHERE project_id = $1 ORDER BY z_index, id', [projectId])
  const frames = rows.filter(row => row.kind === 'frame')
  // Someone creating a document inside a frame expects it there. Documents from
  // Git have no viewport, so place them outside every frame.
  const point = position ?? findDocumentPosition(rows.filter(row => row.kind !== 'frame'), viewport ?? defaultViewport, viewport ? [] : frames)
  if (!point) return
  const frame = [...frames].reverse().find(({ x, y, width, height }) =>
    Math.abs(point.x - x) <= width / 2 && Math.abs(point.y - y) <= height / 2)
  const order = rows.reduce((max, row) => Math.max(max, row.z_index), -layerGap) + layerGap
  const result = await client.query<CanvasObject & { title: string; preview: string | null }>(
    `WITH doc AS (
       INSERT INTO documents (id, project_id) VALUES ($1, $2)
       RETURNING id, project_id, title, content_preview, created_at, updated_at
     ), card AS (
       INSERT INTO canvas_objects (project_id, id, kind, document_id, x, y, z_index, frame_id)
       SELECT project_id, id, 'document', id, $3, $4, $5, $6 FROM doc
       RETURNING id, kind, x, y, width, height, style, z_index AS "zIndex", version, frame_id AS "frameId"
     )
     SELECT card.*, doc.title, doc.content_preview AS preview,
       doc.created_at AS "createdAt", doc.updated_at AS "updatedAt" FROM card JOIN doc USING (id)`,
    [id, projectId, point.x, point.y, order, frame?.id ?? null])
  return result.rows[0]
}

// Lock in stable order and compare every original version before moving anything.
// A stale member invalidates the whole gesture, even when other members match.
export async function moveCanvasObjects(client: PoolClient, projectId: string, moves: z.infer<typeof canvasMoves>) {
  if (!moves.length) return []
  // Frame changes touch many objects. Serialize them with creation and removal.
  await client.query('SELECT id FROM projects WHERE id = $1 FOR UPDATE', [projectId])
  const targets = moves.flatMap(move => move.frameId ?? [])
  const locked = await client.query<{ id: string; version: string; kind: string }>(
    `SELECT id, version, kind FROM canvas_objects WHERE project_id = $1 AND id = ANY($2::uuid[])
     ORDER BY id FOR UPDATE`, [projectId, [...moves.map(move => move.id), ...targets]])
  const objects = new Map(locked.rows.map(row => [row.id, row]))
  if (moves.some(move => !objects.has(move.id))) return 404
  if (targets.some(id => objects.get(id)?.kind !== 'frame')) return 409
  for (const move of moves) {
    const object = objects.get(move.id)
    if (object?.version !== move.version) return 409
    if (object.kind === 'frame' && move.frameId) return 400
    if (object.kind !== 'frame' && Math.max(move.width ?? 0, move.height ?? 0) > 4096) return 400
    if (object.kind === 'document') {
      if ((move.width ?? 160) < 160 || (move.height ?? 78) < 78) return 400
    } else if (move.width === null) return 400
  }
  const result = await client.query<{ id: string; version: string }>(
    `UPDATE canvas_objects o SET x = change.x, y = change.y,
       width = CASE WHEN change.resize THEN change.width ELSE o.width END,
       height = CASE WHEN change.resize THEN change.height ELSE o.height END,
       z_index = COALESCE(change."zIndex", o.z_index),
       frame_id = CASE WHEN change.reframe THEN change."frameId" ELSE o.frame_id END,
       version = gen_random_uuid()
     FROM jsonb_to_recordset($2::jsonb) AS change(id uuid, x int, y int, width int, height int, resize bool, "frameId" uuid, reframe bool, "zIndex" int)
     WHERE o.project_id = $1 AND o.id = change.id
     RETURNING o.id, o.version`,
    [projectId, JSON.stringify(moves.map(move => ({ ...move, resize: move.width !== undefined, reframe: move.frameId !== undefined })))])
  return result.rows
}
