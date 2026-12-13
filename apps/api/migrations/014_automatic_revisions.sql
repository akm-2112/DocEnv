BEGIN;

ALTER TABLE documents
  ADD COLUMN revision_due_at TIMESTAMPTZ,
  ADD COLUMN pending_contributors TEXT[] NOT NULL DEFAULT '{}';

CREATE INDEX documents_due_for_revision ON documents (revision_due_at, id)
  WHERE revision_due_at IS NOT NULL;

ALTER TABLE document_revisions
  ADD COLUMN contributor_ids TEXT[] NOT NULL DEFAULT '{}';

COMMIT;
