# AI access and repository publishing in 0.1

Decisions [D132–D134](decisions.md) supersede the earlier Direct default. Keep the existing project policy menu and Developer settings. Defer the Integrations page, sync switch, per-repository grants and CI credentials.

## Implementation order

1. Migrate stored grants once. Default new projects to Read only. Preserve existing project settings. Add publish only to write grants on projects currently Direct, including SSH registrations. Later policy edits never change that grant.
2. Enforce the matrix below on the server. Recheck publication within the write transaction. Test the upgrade, stale sessions, role changes, project isolation and document overrides.
3. Expose independent permissions in Developer settings. Add Disabled in the existing policy menu. Keep native browser editing available.
4. Make the CLI distinguish preview-only from publish access in human and JSON output. Deny unauthorized publication before uploading Markdown. Verify MCP document access and SSH session behavior.
5. Exercise the real clients with disposable data and record evidence and remaining limitations in feature status and the engineering checklist. Upgrade API and CLI together.

## Effective access

Every operation requires an active personal credential, current project access and a grant for that project. SSH login uses the same grants. Project selection and sync preview can work without agent document access.

| Operation | Conditions |
| --- | --- |
| Preview repository changes | Metadata only, including paths and hashes. No document bodies. |
| Publish repository changes | Edit membership and `sync:publish` for this project. Applies to every repository in it. |
| Read as an agent | `docs:read` or `docs:write`, with AI set to Read only or Direct. Includes passages. |
| Update a section | Edit membership, `docs:write`, Direct policy and an inheriting native document. Revision and conflict checks still apply. |

A publish-only credential can compare repository state and publish without reading document bodies. A preview is a point-in-time check. Revocation, expiry, removal or downgrade takes effect on the next request. The server remains authoritative if permission changes after preview.
