BEGIN;

-- Existing lines keep their IDs, labels and versions. They stay undirected.
-- Each end is attached to an object or holds free canvas coordinates.
ALTER TABLE canvas_connections
  DROP CONSTRAINT canvas_connections_pkey,
  DROP CONSTRAINT canvas_connections_id_key,
  DROP CONSTRAINT canvas_connections_check,
  ALTER COLUMN first_id DROP NOT NULL,
  ALTER COLUMN second_id DROP NOT NULL,
  ADD PRIMARY KEY (project_id, id),
  ADD COLUMN first_x INTEGER CHECK (first_x BETWEEN -1000000 AND 1000000),
  ADD COLUMN first_y INTEGER CHECK (first_y BETWEEN -1000000 AND 1000000),
  ADD COLUMN second_x INTEGER CHECK (second_x BETWEEN -1000000 AND 1000000),
  ADD COLUMN second_y INTEGER CHECK (second_y BETWEEN -1000000 AND 1000000),
  ADD COLUMN route TEXT NOT NULL DEFAULT 'straight' CHECK (route IN ('straight','elbow')),
  ADD COLUMN style JSONB NOT NULL DEFAULT '{"color":"neutral","stroke":"solid","weight":2}'
    CHECK (jsonb_typeof(style) = 'object'),
  ADD CONSTRAINT canvas_connection_first_end CHECK ((first_id IS NULL) = (first_x IS NOT NULL) AND (first_x IS NULL) = (first_y IS NULL)),
  ADD CONSTRAINT canvas_connection_second_end CHECK ((second_id IS NULL) = (second_x IS NOT NULL) AND (second_x IS NULL) = (second_y IS NULL)),
  ADD CONSTRAINT canvas_connection_distinct_ends CHECK (first_id <> second_id);

-- Keep one connection per pair of objects, whichever way it points.
CREATE UNIQUE INDEX canvas_connection_pair
  ON canvas_connections (project_id, LEAST(first_id, second_id), GREATEST(first_id, second_id))
  WHERE first_id IS NOT NULL AND second_id IS NOT NULL;
CREATE INDEX canvas_connection_first ON canvas_connections (project_id, first_id);
CREATE INDEX canvas_connection_second ON canvas_connections (project_id, second_id);

COMMIT;
