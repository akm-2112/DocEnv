BEGIN;

ALTER TABLE canvas_connections
  ADD COLUMN label TEXT,
  ADD CONSTRAINT canvas_connection_label_length CHECK (char_length(label) BETWEEN 1 AND 120);

COMMIT;
