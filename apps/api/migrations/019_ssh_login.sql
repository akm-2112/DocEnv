BEGIN;

-- One scoped grant per registered key. Only a signed challenge can create
-- a usable bearer credential for this kind of grant.
ALTER TABLE personal_access_tokens
  ALTER COLUMN digest DROP NOT NULL,
  ADD COLUMN ssh_key TEXT,
  ADD CONSTRAINT credential_kind CHECK ((digest IS NULL) <> (ssh_key IS NULL));

CREATE UNIQUE INDEX ssh_active_key ON personal_access_tokens(ssh_key)
  WHERE ssh_key IS NOT NULL AND revoked_at IS NULL;

CREATE TABLE ssh_challenges (
  nonce TEXT PRIMARY KEY,
  grant_id UUID NOT NULL REFERENCES personal_access_tokens(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX ssh_challenge_expiry ON ssh_challenges(expires_at);
CREATE INDEX ssh_challenge_grant ON ssh_challenges(grant_id);

CREATE TABLE ssh_sessions (
  digest BYTEA PRIMARY KEY CHECK (octet_length(digest) = 32),
  grant_id UUID NOT NULL REFERENCES personal_access_tokens(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX ssh_session_expiry ON ssh_sessions(expires_at);
CREATE INDEX ssh_session_grant ON ssh_sessions(grant_id);
COMMIT;
