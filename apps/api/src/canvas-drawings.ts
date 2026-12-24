import type { PoolClient } from 'pg'
import { z } from 'zod'
import { changeConnections, checkConnections, connectionChange } from './canvas-connections.js'
import { canvasMoves, canvasPosition, layer, maxFrameSize, moveCanvasObjects } from './canvas-objects.js'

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
  kind: z.enum(['rectangle', 'ellipse', 'text', 'frame']),
  width: z.int().min(32).max(maxFrameSize),
  height: z.int().min(32).max(maxFrameSize),
  label: z.string().max(4000).regex(/^[^\u0000]*$/),
  style,
  zIndex: layer,
  frameId: z.uuid().toLowerCase().nullable().default(null),
}).strict().refine(d => d.kind !== 'text' || d.label.trim().length > 0)
  .refine(d => d.kind === 'frame'
    ? d.label.trim().length > 0 && d.label.length <= 120 && !/[\r\n]/.test(d.label) && !d.frameId
    : d.width <= 4096 && d.height <= 4096)

const drawingChange = z.strictObject({
  id: z.uuid().toLowerCase(),
  version: z.uuid().nullable(),
  drawing: drawing.nullable(),
})
// A plain array changes drawings only. The object form also carries connections,
// so removing or restoring a drawing includes the arrows attached to it.
export const drawingChanges = z.union([
  z.array(drawingChange).max(1000).transform(drawings => ({ drawings, connections: [], moves: [] })),
  z.strictObject({ drawings: z.array(drawingChange).max(1000), connections: z.array(connectionChange).max(1000),
    // Members that join a new frame or leave a removed one, or objects that
    // move together with the free ends of arrows.
    moves: canvasMoves.or(z.tuple([])).default([]) }),
]).refine(({ drawings, connections, moves }) => {
  const rows = [...drawings.map(row => ({ ...row, value: row.drawing })), ...connections.map(row => ({ ...row, value: row.connection }))]
  const ids = [...rows.map(row => row.id), ...moves.map(move => move.id)]
  return rows.length > 0 && (drawings.length > 0 || !moves.length || !!(connections[0].version && connections[0].connection)) && new Set(ids).size === ids.length &&
    rows.every(row => (row.version || row.value) && !!row.version === !!rows[0].version && !!row.value === !!rows[0].value)
})

export class CanvasConflict extends Error {
  constructor(readonly status: number) { super('Canvas changed') }
}

// Serialize inserts against project placement. Lock existing targets in the same
// order as position writes. Validate the whole selection before changing any row.
export async function changeDrawings(client: PoolClient, projectId: string, { drawings: rows, connections, moves }: z.infer<typeof drawingChanges>) {
  await client.query('SELECT id FROM projects WHERE id = $1 FOR UPDATE', [projectId])
  const ids = rows.map(row => row.id)
  const locked = await client.query(
    'SELECT id, version, kind FROM canvas_objects WHERE project_id = $1 AND id = ANY($2::uuid[]) ORDER BY id FOR UPDATE',
    [projectId, ids])
  const current = new Map(locked.rows.map(row => [row.id, row]))
  for (const row of rows) {
    const old = current.get(row.id)
    if ((old?.version ?? null) !== row.version) return 409
    if (old && (old.kind === 'document' || (row.drawing && row.drawing.kind !== old.kind))) return 404
  }
  if (!await checkConnections(client, projectId, connections)) return 409
  if (!rows.length) {
    const moved = await moveCanvasObjects(client, projectId, moves)
    return Array.isArray(moved) ? [...moved, ...await changeConnections(client, projectId, connections)] : moved
  }
  if (!rows[0].drawing) {
    // Report members and arrows this client has not seen instead of changing them silently.
    const members = await client.query(
      `SELECT 1 FROM canvas_objects WHERE project_id = $1 AND frame_id = ANY($2::uuid[]) AND NOT id = ANY($3::uuid[]) LIMIT 1`,
      [projectId, ids, [...ids, ...moves.map(move => move.id)]])
    if (members.rowCount) return 409
    const attached = await client.query(
      `SELECT 1 FROM canvas_connections WHERE project_id = $1 AND NOT id = ANY($3::uuid[])
         AND (first_id = ANY($2::uuid[]) OR second_id = ANY($2::uuid[])) LIMIT 1`,
      [projectId, ids, connections.map(row => row.id)])
    if (attached.rowCount) return 409
    const released = await moveCanvasObjects(client, projectId, moves)
    if (!Array.isArray(released)) return released
    await changeConnections(client, projectId, connections)
    await client.query('DELETE FROM canvas_objects WHERE project_id = $1 AND id = ANY($2::uuid[])', [projectId, ids])
    return released
  }

  const created = new Set(rows.flatMap(row => row.drawing?.kind === 'frame' ? row.id : []))
  const frames = [...new Set(rows.flatMap(row => row.drawing?.frameId ?? []))].filter(id => !created.has(id))
  const found = await client.query("SELECT 1 FROM canvas_objects WHERE project_id = $1 AND id = ANY($2::uuid[]) AND kind = 'frame'", [projectId, frames])
  if (found.rowCount !== frames.length) return 409

  const data = JSON.stringify(rows.map(({ id, drawing }) => ({ id, ...drawing })))
  const source = 'jsonb_to_recordset($2::jsonb) AS d(id uuid, kind text, x int, y int, width int, height int, label text, style jsonb, "zIndex" int, "frameId" uuid)'
  const sql = rows[0].version
    ? `UPDATE canvas_objects o SET x=d.x, y=d.y, width=d.width, height=d.height, label=d.label,
         style=d.style, frame_id=d."frameId", version=gen_random_uuid()
       FROM ${source} WHERE o.project_id=$1 AND o.id=d.id RETURNING o.id, o.version`
    : `INSERT INTO canvas_objects (project_id,id,kind,x,y,width,height,label,style,z_index,frame_id)
       SELECT $1,id,kind,x,y,width,height,label,style,"zIndex","frameId" FROM ${source} RETURNING id, version`
  const saved = (await client.query(sql, [projectId, data])).rows
  const moved = await moveCanvasObjects(client, projectId, moves)
  // Undo the inserted drawings too.
  if (!Array.isArray(moved)) throw new CanvasConflict(moved)
  return [...saved, ...moved, ...await changeConnections(client, projectId, connections)]
}
