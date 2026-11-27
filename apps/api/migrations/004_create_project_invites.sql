CREATE TABLE project_invites (
  id UUID PRIMARY KEY,
  project_id UUID NOT NULL REFERENCES projects(id),
  issued_by TEXT NOT NULL REFERENCES "user"(id),
  role TEXT NOT NULL CHECK (role IN ('view', 'edit')),
  token_digest TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (now() + INTERVAL '168 hours'),
  redeemed_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  CHECK (redeemed_at IS NULL OR revoked_at IS NULL)
);
