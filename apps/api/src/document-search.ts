import type { Pool } from 'pg'

type SearchResult = { id: string; title: string; snippet: string | null }

export async function searchDocuments(database: Pool, projectId: string, query: string) {
  // Join inline runs without spaces so a phrase still matches across formatting changes.
  const result = await database.query<SearchResult>(
    `WITH searchable AS MATERIALIZED (
       SELECT d.id, d.title, strpos(lower(d.title), lower($2)) AS title_hit,
         (SELECT regexp_replace(string_agg(
            CASE WHEN block->>'type' = 'image' THEN block->'attrs'->>'alt'
              ELSE (SELECT string_agg(CASE WHEN part->>'type' = 'hardBreak' THEN ' ' ELSE part->>'text' END,
                                      '' ORDER BY part_index)
                    FROM jsonb_array_elements(block->'content') WITH ORDINALITY AS parts(part, part_index))
            END, ' ' ORDER BY block_index), '[[:space:]]+', ' ', 'g')
          FROM jsonb_path_query(d.content, 'strict $.** ? (
            @.type == "paragraph" || @.type == "heading" || @.type == "codeBlock" || @.type == "image"
          )') WITH ORDINALITY AS blocks(block, block_index)) AS body
       FROM documents d WHERE d.project_id = $1
     ), matches AS (
       SELECT *, strpos(lower(body), lower($2)) AS body_hit FROM searchable
     )
     SELECT id, title,
       CASE WHEN body_hit > 45 THEN '…' ELSE '' END ||
       substr(body, greatest(1, body_hit - 44), 160) AS snippet
     FROM matches WHERE title_hit > 0 OR body_hit > 0
     ORDER BY (lower(title) = lower($2)) DESC, (title_hit > 0) DESC, title_hit, lower(title), id
     LIMIT 51`,
    [projectId, query],
  )
  return { results: result.rows.slice(0, 50), hasMore: result.rows.length > 50 }
}
