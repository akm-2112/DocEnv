BEGIN;

ALTER TABLE documents
  ADD COLUMN live_version BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN revision_number BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN collaboration_generation BIGINT NOT NULL DEFAULT 1;

-- Cover the title, legacy JSON and Yjs writers without counting layout changes
-- or the first encoding of an existing JSON body as edits.
CREATE FUNCTION advance_document_live_version() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.title IS DISTINCT FROM OLD.title
    OR NEW.content IS DISTINCT FROM OLD.content
    OR NEW.collaboration_generation <> OLD.collaboration_generation
    OR (OLD.collaboration_state IS NOT NULL AND NEW.collaboration_state IS DISTINCT FROM OLD.collaboration_state)
  THEN
    NEW.live_version := OLD.live_version + 1;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER document_live_version
BEFORE UPDATE OF title, content, collaboration_state, collaboration_generation ON documents
FOR EACH ROW EXECUTE FUNCTION advance_document_live_version();

CREATE TABLE document_revisions (
  id UUID PRIMARY KEY,
  document_id UUID NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  revision_number BIGINT NOT NULL CHECK (revision_number > 0),
  live_version BIGINT NOT NULL,
  title TEXT NOT NULL,
  snapshot BYTEA NOT NULL,
  format_version SMALLINT NOT NULL DEFAULT 1,
  source TEXT NOT NULL CHECK (source IN ('manual', 'automatic', 'ai', 'sync', 'restore')),
  name TEXT CHECK (length(btrim(name)) BETWEEN 1 AND 120),
  created_by TEXT REFERENCES "user"(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (document_id, revision_number),
  CHECK (source <> 'manual' OR name IS NOT NULL)
);

COMMIT;
