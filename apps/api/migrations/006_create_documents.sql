BEGIN;

CREATE TABLE documents (
  id UUID PRIMARY KEY,
  project_id UUID NOT NULL REFERENCES projects(id),
  title TEXT NOT NULL DEFAULT 'Untitled' CHECK (length(btrim(title)) BETWEEN 1 AND 120),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX documents_project_order ON documents (project_id, created_at, id);

COMMIT;
