# Version 1 workspace and project access

Proposed on 2026-11-25. [D043–D047 and D064–D067](decisions.md) describe the confirmed product behavior. The table names and access defaults below are for review before a migration.

## Records and relationships

| Record | Purpose |
| --- | --- |
| Workspace | The company workspace named during first-admin setup. Start with one workspace per installation. Give it a stable ID so projects and memberships have an explicit owner. |
| Account | The person who signs in. Use the chosen authentication library for credentials and sessions. Keep project roles in DocEnv. |
| Workspace membership | Links an account to a workspace as a Workspace admin or member. Each account has at most one membership in a given workspace. |
| Project | Belongs to a workspace. Keep today’s project ID and name. Store whether access is workspace-wide or restricted. |
| Project access grant | Links a project to a workspace member with an explicit View or Edit role. Keep the project and member in the same workspace and allow one grant per member per project. |
| Project invite | Identifies the project, View or Edit role, issuer, token digest, expiry, and redemption or revocation. The link contains the token. Store its digest in the database. |

Version 1 onboarding uses View and Edit invites. The broader role and group model stays in the product decisions. This proposal leaves room to extend access grants when those features are scheduled.

## Access in the signed-in app

- Evaluate workspace membership before listing or opening projects. A restricted project is visible to explicitly granted members and Workspace admins. Workspace admins get the automatic read access in D045.
- For workspace-wide projects, the proposed default is View for workspace members. Edit requires an explicit grant. Start new projects as restricted unless the creator deliberately chooses workspace-wide access. Confirm both defaults before implementation.
- Check permissions on the server for HTTP routes and live connections. Scope database reads by workspace and return only the projects the member is allowed to see.
- The first admin creates the workspace and its initial membership through the one-time setup link. Invite redemption requires a signed-in account. Validate and consume the single-use token in the same database transaction that grants access, so concurrent redemptions yield only one successful grant. Unused links expire after seven days and can be revoked.

## Migration and review points

Migration `002_create_workspaces.sql` introduces workspace records and a nullable workspace reference on projects. Project creation now assigns the signed-in admin's workspace, and the project list reads only from that workspace. Older local project rows are unassigned and excluded from the list. Assigning them to a workspace requires an explicit development-data migration decision.

Migration `003_create_auth_and_memberships.sql` adds the Better Auth tables and workspace memberships. First-admin setup inserts the workspace, user, password credential, and admin membership in one PostgreSQL transaction. A database lock prevents concurrent setup requests from creating two workspaces. Browser sign-in uses Better Auth sessions.

Migration `004_create_project_invites.sql` adds invite records. Workspace admins can issue View or Edit links for projects in their workspace. Links expire after seven days and carry their token in the URL fragment.

Migration `005_create_project_access_grants.sql` adds View and Edit grants for members. A signed-in account can redeem an invite through the API. The transaction consumes the token, adds membership if needed, and records the grant. For now a View invite preserves an existing Edit grant. The workspace list includes granted projects for members. Browser acceptance, invite-based account creation, and invite management remain open.

Decide the initial project creator role and project-creation policy before adding the signed-in Create Project form. Also decide whether an invite upgrades an existing role and whether the installer can regenerate an unused setup link.

Verify that a fresh install can create its first Workspace admin, a single-use invite cannot be redeemed twice, and a restricted project appears only to authorized users. Test View and Edit against both HTTP and live updates when the collaboration server is wired in.
