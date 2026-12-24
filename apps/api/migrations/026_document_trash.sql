BEGIN;

-- Deleted documents keep their row, revisions and policy. Their card and
-- connections move into `trash`, so nothing on the canvas refers to them.
ALTER TABLE documents RENAME TO document_records;
ALTER TABLE document_records
  ADD COLUMN trashed_at TIMESTAMPTZ,
  ADD COLUMN trashed_by TEXT REFERENCES "user"(id) ON DELETE SET NULL,
  ADD COLUMN trash JSONB CHECK (jsonb_typeof(trash) = 'object'),
  ADD CONSTRAINT document_trash_state CHECK ((trashed_at IS NULL) = (trash IS NULL) AND (trashed_at IS NOT NULL OR trashed_by IS NULL));
CREATE INDEX document_trash ON document_records (project_id, trashed_at) WHERE trashed_at IS NOT NULL;

-- Everything else reads and writes active documents through this view. A new
-- query cannot expose a deleted document by forgetting a condition. Recreate the
-- view when a later migration adds a document column.
DO $$
BEGIN
  EXECUTE 'CREATE VIEW documents AS SELECT ' || (
    SELECT string_agg(quote_ident(attname), ', ' ORDER BY attnum) FROM pg_attribute
    WHERE attrelid = 'document_records'::regclass AND attnum > 0 AND NOT attisdropped
      AND attname NOT IN ('trashed_at', 'trashed_by', 'trash')
  ) || ' FROM document_records WHERE trashed_at IS NULL';
END $$;

COMMIT;
