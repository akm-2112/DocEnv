BEGIN;

ALTER TABLE projects
  DROP CONSTRAINT projects_ai_policy_check,
  ADD CONSTRAINT projects_ai_policy_check CHECK (ai_policy IN ('disabled', 'read-only', 'direct')),
  ALTER COLUMN ai_policy SET DEFAULT 'read-only';

ALTER TABLE personal_token_projects
  DROP CONSTRAINT personal_token_projects_scope_check,
  ADD COLUMN publish BOOLEAN NOT NULL DEFAULT false,
  ADD CONSTRAINT personal_token_projects_scope_check CHECK (scope IN ('none', 'read', 'write'));

-- SSH registrations and personal tokens share this table. Preserve the old
-- project-level publishing capability once, independently of later AI changes.
UPDATE personal_token_projects s SET publish = true
FROM projects p
WHERE p.id = s.project_id AND p.ai_policy = 'direct' AND s.scope = 'write';

COMMIT;
