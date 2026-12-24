BEGIN;

-- Membership is explicit. Resizing a frame over other objects never captures them,
-- and removing a frame keeps everything that was inside.
ALTER TABLE canvas_objects
  ADD COLUMN frame_id UUID,
  ADD CONSTRAINT canvas_object_frame FOREIGN KEY (project_id, frame_id)
    REFERENCES canvas_objects (project_id, id) ON DELETE SET NULL (frame_id),
  ADD CONSTRAINT canvas_frame_depth CHECK (kind <> 'frame' OR frame_id IS NULL);
CREATE INDEX canvas_object_members ON canvas_objects (project_id, frame_id) WHERE frame_id IS NOT NULL;

-- Sort documents by their last title or text change.
ALTER TABLE documents ADD COLUMN updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp();
UPDATE documents d SET updated_at = GREATEST(d.created_at,
  (SELECT max(r.created_at) FROM document_revisions r WHERE r.document_id = d.id));

CREATE FUNCTION touch_document() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.title IS DISTINCT FROM OLD.title OR NEW.content IS DISTINCT FROM OLD.content THEN
    NEW.updated_at := clock_timestamp();
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER document_touched BEFORE UPDATE ON documents FOR EACH ROW EXECUTE FUNCTION touch_document();

COMMIT;
