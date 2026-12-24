import type { PoolClient } from 'pg'
import { z } from 'zod'
import { canvasPosition } from './canvas-objects.js'

const end = z.union([z.strictObject({ id: z.uuid().toLowerCase() }), canvasPosition.strict()])
const connection = z.strictObject({
  first: end,
  second: end,
  direction: z.enum(['none', 'forward', 'reverse', 'both']),
  route: z.enum(['straight', 'elbow']),
  label: z.string().trim().max(120).regex(/^[^\u0000\r\n]*$/).nullable(),
  style: z.strictObject({
    color: z.enum(['neutral', 'red', 'orange', 'amber', 'green', 'blue', 'purple', 'pink']),
    stroke: z.enum(['solid', 'dashed', 'dotted']),
    weight: z.literal([1, 2, 4]),
  }),
}).refine(({ first, second }) => !('id' in first && 'id' in second && first.id === second.id))

export const connectionChange = z.strictObject({
  id: z.uuid().toLowerCase(),
  version: z.uuid().nullable(),
  connection: connection.nullable(),
})
export type CanvasConnection = z.infer<typeof connection> & { id: string; version: string }
type Changes = z.infer<typeof connectionChange>[]

export const connectionEnds = ['first', 'second'].map(name =>
  `'${name}', CASE WHEN ${name}_id IS NULL THEN json_build_object('x', ${name}_x, 'y', ${name}_y)
     ELSE json_build_object('id', ${name}_id) END`).join(', ')

// The caller holds the project lock.
export async function checkConnections(client: PoolClient, projectId: string, rows: Changes) {
  const { rows: current } = await client.query<{ id: string; version: string }>(
    'SELECT id, version FROM canvas_connections WHERE project_id = $1 AND id = ANY($2::uuid[]) ORDER BY id FOR UPDATE',
    [projectId, rows.map(row => row.id)])
  const versions = new Map(current.map(row => [row.id, row.version]))
  return rows.every(row => (versions.get(row.id) ?? null) === row.version)
}

export async function changeConnections(client: PoolClient, projectId: string, rows: Changes) {
  if (!rows.length) return []
  if (!rows[0].connection) {
    await client.query('DELETE FROM canvas_connections WHERE project_id = $1 AND id = ANY($2::uuid[])',
      [projectId, rows.map(row => row.id)])
    return []
  }
  const data = JSON.stringify(rows.map(({ id, connection }) => ({ id, ...connection, label: connection!.label || null })))
  const source = `(SELECT id, direction, route, label, style,
      (first->>'id')::uuid AS first_id, (first->>'x')::int AS first_x, (first->>'y')::int AS first_y,
      (second->>'id')::uuid AS second_id, (second->>'x')::int AS second_x, (second->>'y')::int AS second_y
    FROM jsonb_to_recordset($2::jsonb)
      AS c(id uuid, first jsonb, second jsonb, direction text, route text, label text, style jsonb)) AS c`
  const columns = ['first_id', 'first_x', 'first_y', 'second_id', 'second_x', 'second_y', 'direction', 'route', 'label', 'style']
  const sql = rows[0].version
    ? `UPDATE canvas_connections o SET ${columns.map(name => `${name}=c.${name}`).join(', ')}, version=gen_random_uuid()
       FROM ${source} WHERE o.project_id=$1 AND o.id=c.id RETURNING o.id, o.version`
    : `INSERT INTO canvas_connections (project_id, id, ${columns.join(', ')})
       SELECT $1, id, ${columns.join(', ')} FROM ${source} RETURNING id, version`
  return (await client.query<{ id: string; version: string }>(sql, [projectId, data])).rows
}
