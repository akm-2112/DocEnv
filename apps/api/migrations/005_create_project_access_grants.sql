BEGIN;

ALTER TABLE projects ADD UNIQUE (id, workspace_id);

CREATE TABLE project_access_grants (
  project_id UUID NOT NULL,
  workspace_id UUID NOT NULL,
  user_id TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('view', 'edit')),
  PRIMARY KEY (project_id, user_id),
  FOREIGN KEY (project_id, workspace_id) REFERENCES projects (id, workspace_id),
  FOREIGN KEY (workspace_id, user_id) REFERENCES workspace_memberships (workspace_id, user_id)
);

COMMIT;
