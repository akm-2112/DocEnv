BEGIN;

-- Coordinates are object centers in canvas units. Document cards retain their
-- document UUID so saved links and legacy connection endpoints stay valid.
CREATE TABLE canvas_objects (
  project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  id UUID NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('document','rectangle','ellipse','text','frame')),
  document_id UUID,
  x INTEGER NOT NULL CHECK (x BETWEEN -1000000 AND 1000000),
  y INTEGER NOT NULL CHECK (y BETWEEN -1000000 AND 1000000),
  width INTEGER CHECK (width BETWEEN 1 AND 2000000),
  height INTEGER CHECK (height BETWEEN 1 AND 2000000),
  style JSONB NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(style) = 'object'),
  z_index INTEGER NOT NULL DEFAULT 0,
  version UUID NOT NULL DEFAULT gen_random_uuid(),
  PRIMARY KEY (project_id, id),
  FOREIGN KEY (project_id, document_id) REFERENCES documents(project_id, id) ON DELETE CASCADE,
  CHECK ((kind = 'document' AND document_id IS NOT NULL AND id = document_id)
      OR (kind <> 'document' AND document_id IS NULL AND width IS NOT NULL AND height IS NOT NULL)),
  CHECK ((width IS NULL) = (height IS NULL))
);

-- Reproduce cardPosition's original three-column fallback, counting even
-- documents that already had explicit coordinates.
WITH ranked AS (
  SELECT *, row_number() OVER (PARTITION BY project_id ORDER BY created_at, id) - 1 AS idx
  FROM documents
)
INSERT INTO canvas_objects (project_id, id, kind, document_id, x, y, z_index)
SELECT project_id, id, 'document', id,
       COALESCE(canvas_x, CASE idx % 3 WHEN 0 THEN 0 WHEN 1 THEN 270 ELSE -270 END),
       COALESCE(canvas_y, 142 * (idx / 3)), idx
FROM ranked;

ALTER TABLE canvas_connections
  DROP CONSTRAINT canvas_connections_project_id_first_id_fkey,
  DROP CONSTRAINT canvas_connections_project_id_second_id_fkey,
  ADD FOREIGN KEY (project_id, first_id) REFERENCES canvas_objects(project_id, id) ON DELETE CASCADE,
  ADD FOREIGN KEY (project_id, second_id) REFERENCES canvas_objects(project_id, id) ON DELETE CASCADE,
  ADD COLUMN id UUID NOT NULL DEFAULT gen_random_uuid() UNIQUE,
  ADD COLUMN version UUID NOT NULL DEFAULT gen_random_uuid(),
  ADD COLUMN direction TEXT NOT NULL DEFAULT 'none' CHECK (direction IN ('none','forward','reverse','both'));

ALTER TABLE documents DROP COLUMN canvas_x, DROP COLUMN canvas_y;
COMMIT;
