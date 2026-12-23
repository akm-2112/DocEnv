import type { PoolClient } from 'pg'
import { z } from 'zod'
import { canvasCoordinateLimit, findDocumentPosition, type CreationViewport } from './document-placement.js'

const coordinate = z.number().int().min(-canvasCoordinateLimit).max(canvasCoordinateLimit)
export const canvasPosition = z.object({ x: coordinate, y: coordinate })
export const objectMove = canvasPosition.extend({ id: z.uuid().toLowerCase(), version: z.uuid() })
// Omit both dimensions to move only. A null pair restores content-sized cards.
const change = objectMove.extend({
  width: z.number().int().min(32).max(4096).nullable().optional(),
  height: z.number().int().min(32).max(4096).nullable().optional(),
}).refine(({ width, height }) => typeof width === typeof height)
export const canvasMoves = z.array(change).min(1).max(1000)
  .refine(moves => new Set(moves.map(move => move.id)).size === moves.length)

export type CanvasObject = z.infer<typeof objectMove> & {
  kind: 'document' | 'rectangle' | 'ellipse' | 'text' | 'frame'
  width: number | null
  height: number | null
  zIndex: number
  style: Record<string, unknown>
}

// The caller owns the project transaction, including the document insert.
export async function createCanvasCard(client: PoolClient, projectId: string, id: string,
  viewport: CreationViewport = { x: 0, y: 0, width: 1200, height: 800 }) {
  const { rows } = await client.query('SELECT x, y, z_index FROM canvas_objects WHERE project_id = $1', [projectId])
  const point = findDocumentPosition(rows, viewport)
  if (!point) return
  const order = rows.reduce((max, row) => Math.max(max, row.z_index), -1) + 1
  const result = await client.query<CanvasObject & { title: string; preview: string | null }>(
    `WITH doc AS (
       INSERT INTO documents (id, project_id) VALUES ($1, $2)
       RETURNING id, project_id, title, content_preview
     ), card AS (
       INSERT INTO canvas_objects (project_id, id, kind, document_id, x, y, z_index)
       SELECT project_id, id, 'document', id, $3, $4, $5 FROM doc
       RETURNING id, kind, x, y, width, height, style, z_index AS "zIndex", version
     )
     SELECT card.*, doc.title, doc.content_preview AS preview FROM card JOIN doc USING (id)`,
    [id, projectId, point.x, point.y, order])
  return result.rows[0]
}

// Lock in stable order and compare every original version before moving anything.
// A stale member invalidates the whole gesture, even when other members match.
export async function moveCanvasObjects(client: PoolClient, projectId: string, moves: z.infer<typeof canvasMoves>) {
  const locked = await client.query<{ id: string; version: string; kind: string }>(
    `SELECT id, version, kind FROM canvas_objects WHERE project_id = $1 AND id = ANY($2::uuid[])
     ORDER BY id FOR UPDATE`, [projectId, moves.map(move => move.id)])
  if (locked.rowCount !== moves.length) return 404
  const objects = new Map(locked.rows.map(row => [row.id, row]))
  for (const move of moves) {
    const object = objects.get(move.id)
    if (object?.version !== move.version) return 409
    if (object.kind === 'document') {
      if ((move.width ?? 160) < 160 || (move.height ?? 78) < 78) return 400
    } else if (move.width === null) return 400
  }
  const result = await client.query<{ id: string; version: string }>(
    `UPDATE canvas_objects o SET x = change.x, y = change.y,
       width = CASE WHEN change.resize THEN change.width ELSE o.width END,
       height = CASE WHEN change.resize THEN change.height ELSE o.height END,
       version = gen_random_uuid()
     FROM jsonb_to_recordset($2::jsonb) AS change(id uuid, x int, y int, width int, height int, resize bool)
     WHERE o.project_id = $1 AND o.id = change.id
     RETURNING o.id, o.version`,
    [projectId, JSON.stringify(moves.map(move => ({ ...move, resize: move.width !== undefined })))])
  return result.rows
}
