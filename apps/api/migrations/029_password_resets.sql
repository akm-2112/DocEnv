BEGIN;

-- One open link per person. A new link replaces the last one, and use deletes it.
CREATE TABLE password_resets (
  user_id TEXT PRIMARY KEY REFERENCES "user"(id) ON DELETE CASCADE,
  -- Null when the link came from the server command.
  issued_by TEXT REFERENCES "user"(id) ON DELETE CASCADE,
  token_digest TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL DEFAULT now() + INTERVAL '15 minutes'
);

-- Remembers former admins, so demoting one does not open their account to a reset link.
ALTER TABLE membership_records ADD COLUMN was_admin BOOLEAN NOT NULL DEFAULT false;
UPDATE membership_records SET was_admin = true
  WHERE role = 'admin' OR user_id IN (SELECT issued_by FROM project_invites);

COMMIT;
