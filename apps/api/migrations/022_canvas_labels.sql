ALTER TABLE canvas_objects ADD COLUMN label TEXT NOT NULL DEFAULT ''
  CHECK (char_length(label) <= 4000);
