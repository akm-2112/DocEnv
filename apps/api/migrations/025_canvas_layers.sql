BEGIN;

-- Documents, shapes and text now share one freely ordered layer. Keep what people
-- see today, with frames at the back, then drawings, then documents. Gaps let an
-- item move between two others without changing them.
UPDATE canvas_objects o SET z_index = ranked.position * 1024
FROM (
  SELECT project_id, id, row_number() OVER (
    PARTITION BY project_id
    ORDER BY CASE kind WHEN 'frame' THEN 0 WHEN 'document' THEN 2 ELSE 1 END, z_index, id) AS position
  FROM canvas_objects
) ranked
WHERE o.project_id = ranked.project_id AND o.id = ranked.id;

COMMIT;
