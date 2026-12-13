ALTER TABLE workspaces
  ADD COLUMN revision_retention_days INTEGER NOT NULL DEFAULT 90 CHECK (revision_retention_days > 0),
  ADD COLUMN revision_keep_latest INTEGER NOT NULL DEFAULT 50 CHECK (revision_keep_latest > 0),
  ADD COLUMN revision_cleanup_day DATE;
