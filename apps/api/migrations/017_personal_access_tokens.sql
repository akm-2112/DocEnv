BEGIN;

CREATE TABLE personal_access_tokens (
  id UUID PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 80),
  digest BYTEA NOT NULL UNIQUE CHECK (octet_length(digest) = 32),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ
);
CREATE INDEX personal_access_tokens_owner ON personal_access_tokens(user_id, created_at DESC);

CREATE TABLE personal_token_projects (
  token_id UUID NOT NULL REFERENCES personal_access_tokens(id) ON DELETE CASCADE,
  project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  scope TEXT NOT NULL CHECK (scope IN ('read', 'write')),
  PRIMARY KEY (token_id, project_id)
);
CREATE INDEX personal_token_projects_project ON personal_token_projects(project_id);

ALTER TABLE projects ADD COLUMN ai_policy TEXT NOT NULL DEFAULT 'direct'
  CHECK (ai_policy IN ('direct', 'read-only'));
ALTER TABLE documents ADD COLUMN ai_policy TEXT NOT NULL DEFAULT 'inherit'
  CHECK (ai_policy IN ('inherit', 'read-only'));

COMMIT;
