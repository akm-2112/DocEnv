BEGIN;

ALTER TABLE documents
  ADD COLUMN canvas_x INTEGER,
  ADD COLUMN canvas_y INTEGER,
  ADD CONSTRAINT documents_canvas_position CHECK (
    (canvas_x IS NULL AND canvas_y IS NULL) OR
    (canvas_x IS NOT NULL AND canvas_y IS NOT NULL AND
      canvas_x BETWEEN -1000000 AND 1000000 AND canvas_y BETWEEN -1000000 AND 1000000)
  ),
  ADD UNIQUE (project_id, id);

CREATE TABLE canvas_connections (
  project_id UUID NOT NULL,
  first_id UUID NOT NULL,
  second_id UUID NOT NULL,
  PRIMARY KEY (project_id, first_id, second_id),
  FOREIGN KEY (project_id, first_id) REFERENCES documents (project_id, id) ON DELETE CASCADE,
  FOREIGN KEY (project_id, second_id) REFERENCES documents (project_id, id) ON DELETE CASCADE,
  CHECK (first_id < second_id)
);

COMMIT;
