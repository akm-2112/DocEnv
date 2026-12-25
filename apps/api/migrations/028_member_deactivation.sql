BEGIN;

-- Deactivated people keep their row, project grants and past work.
ALTER TABLE workspace_memberships RENAME TO membership_records;
ALTER TABLE membership_records ADD COLUMN deactivated_at TIMESTAMPTZ;

-- Access checks read active members through this view, so a new query cannot
-- forget the condition. Recreate it when a later migration adds a column.
CREATE VIEW workspace_memberships AS
  SELECT workspace_id, user_id, role FROM membership_records WHERE deactivated_at IS NULL;

COMMIT;
