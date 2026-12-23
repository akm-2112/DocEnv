import type { PoolClient } from 'pg'
import { z } from 'zod'
import { canvasPosition } from './canvas-objects.js'

const style = z.strictObject({
  color: z.enum(['neutral', 'red', 'orange', 'amber', 'green', 'blue', 'purple', 'pink']),
  fill: z.enum(['transparent', 'soft', 'solid']),
  stroke: z.enum(['solid', 'dashed', 'dotted']),
  weight: z.literal([1, 2, 4]),
  size: z.literal([14, 18, 24, 36]),
  bold: z.boolean(),
  align: z.enum(['left', 'center', 'right']),
})
const drawing = canvasPosition.extend({
  kind: z.enum(['rectangle', 'ellipse', 'text']),
  width: z.int().min(32).max(4096),
  height: z.int().min(32).max(4096),
  label: z.string().max(4000).regex(/^[^\u0000]*$/),
  style,
  zIndex: z.int().min(0).max(2147483646),
}).strict().refine(d => d.kind !== 'text' || d.label.trim().length > 0)

export const drawingChanges = z.array(z.strictObject({
  id: z.uuid().toLowerCase(),
  version: z.uuid().nullable(),
  drawing: drawing.nullable(),
})).min(1).max(1000).refine(rows => new Set(rows.map(r => r.id)).size === rows.length &&
  rows.every(r => (r.version || r.drawing) && !!r.version === !!rows[0].version && !!r.drawing === !!rows[0].drawing))

// Serialize inserts against project placement. Lock existing targets in the same
// order as position writes. Validate the whole selection before changing any row.
export async function changeDrawings(client: PoolClient, projectId: string, rows: z.infer<typeof drawingChanges>) {
  await client.query('SELECT id FROM projects WHERE id = $1 FOR UPDATE', [projectId])
  const ids = rows.map(row => row.id)
  const locked = await client.query(
    'SELECT id, version, kind FROM canvas_objects WHERE project_id = $1 AND id = ANY($2::uuid[]) ORDER BY id FOR UPDATE',
    [projectId, ids])
  const current = new Map(locked.rows.map(row => [row.id, row]))
  for (const row of rows) {
    const old = current.get(row.id)
    if ((old?.version ?? null) !== row.version) return 409
    if (old && (old.kind === 'document' || old.kind === 'frame' || (row.drawing && row.drawing.kind !== old.kind))) return 404
  }
  if (!rows[0].drawing) {
    await client.query('DELETE FROM canvas_objects WHERE project_id = $1 AND id = ANY($2::uuid[])', [projectId, ids])
    return []
  }

  const data = JSON.stringify(rows.map(({ id, drawing }) => ({ id, ...drawing })))
  const source = 'jsonb_to_recordset($2::jsonb) AS d(id uuid, kind text, x int, y int, width int, height int, label text, style jsonb, "zIndex" int)'
  const sql = rows[0].version
    ? `UPDATE canvas_objects o SET x=d.x, y=d.y, width=d.width, height=d.height, label=d.label,
         style=d.style, version=gen_random_uuid()
       FROM ${source} WHERE o.project_id=$1 AND o.id=d.id RETURNING o.id, o.version`
    : `INSERT INTO canvas_objects (project_id,id,kind,x,y,width,height,label,style,z_index)
       SELECT $1,id,kind,x,y,width,height,label,style,"zIndex" FROM ${source} RETURNING id, version`
  return (await client.query(sql, [projectId, data])).rows
}
