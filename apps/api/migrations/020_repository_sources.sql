CREATE TABLE repository_sources (
  project_id UUID NOT NULL,
  repository_id UUID NOT NULL,
  path TEXT NOT NULL CHECK (path <> ''),
  document_id UUID NOT NULL UNIQUE,
  published_hash TEXT NOT NULL CHECK (published_hash ~ '^[0-9a-f]{64}$'),
  git_hash TEXT CHECK (git_hash ~ '^[0-9a-f]{64}$'),
  state TEXT NOT NULL CHECK (state IN ('synced', 'paused', 'missing')),
  PRIMARY KEY (project_id, repository_id, path),
  FOREIGN KEY (project_id, document_id) REFERENCES documents(project_id, id) ON DELETE CASCADE
);
