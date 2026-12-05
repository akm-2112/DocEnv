BEGIN;

CREATE FUNCTION document_card_preview(body JSONB) RETURNS TEXT
LANGUAGE SQL IMMUTABLE STRICT PARALLEL SAFE AS $$
  SELECT left(btrim(regexp_replace(string_agg(block_text.text, ' ' ORDER BY block.position), '[[:space:]]+', ' ', 'g')), 140)
  FROM jsonb_path_query(body, 'strict $.** ? (
    @.type == "paragraph" || @.type == "heading" || @.type == "codeBlock" || @.type == "image"
  )') WITH ORDINALITY AS block(node, position)
  CROSS JOIN LATERAL (
    SELECT CASE WHEN block.node->>'type' = 'image' THEN block.node->'attrs'->>'alt' ELSE (
      SELECT string_agg(CASE WHEN part.node->>'type' = 'hardBreak' THEN ' ' ELSE part.node->>'text' END,
                        '' ORDER BY part.position)
      FROM jsonb_array_elements(coalesce(block.node->'content', '[]'::jsonb)) WITH ORDINALITY AS part(node, position)
    ) END AS text
  ) block_text;
$$;

ALTER TABLE documents ADD COLUMN content_preview TEXT GENERATED ALWAYS AS (document_card_preview(content)) STORED;

COMMIT;
