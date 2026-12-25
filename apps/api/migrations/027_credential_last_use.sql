BEGIN;

-- Accurate to a few minutes, so reads do not write on every request.
ALTER TABLE personal_access_tokens ADD COLUMN last_used_at TIMESTAMPTZ;

COMMIT;
