# DocEnv API

`src/app.ts` sets up Fastify and registers routes. `src/server.ts` starts the HTTP listener. Keeping those separate lets us exercise the routes without opening a port.

Create a dedicated `docenv` database in a local PostgreSQL instance. DBngin works for local development. With Node.js 22 and PostgreSQL's `psql` client available, run these commands from the repository root. Replace the example connection URL with your database login and port.

```sh
export DATABASE_URL='postgresql://postgres@127.0.0.1:5432/docenv'
export AUTH_SECRET="$(openssl rand -hex 32)"
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f apps/api/migrations/001_create_projects.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f apps/api/migrations/002_create_workspaces.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f apps/api/migrations/003_create_auth_and_memberships.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f apps/api/migrations/004_create_project_invites.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f apps/api/migrations/005_create_project_access_grants.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f apps/api/migrations/006_create_documents.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f apps/api/migrations/007_add_document_content.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f apps/api/migrations/008_add_canvas_layout.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f apps/api/migrations/009_add_document_collaboration.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f apps/api/migrations/010_add_document_card_previews.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f apps/api/migrations/011_add_canvas_connection_labels.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f apps/api/migrations/012_add_project_images.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f apps/api/migrations/013_document_revisions.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f apps/api/migrations/014_automatic_revisions.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f apps/api/migrations/015_revision_retention.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f apps/api/migrations/016_revision_restore.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f apps/api/migrations/017_personal_access_tokens.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f apps/api/migrations/018_ai_revision_attribution.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f apps/api/migrations/019_ssh_login.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f apps/api/migrations/020_repository_sources.sql
npm ci --prefix apps/api
npm run build --prefix apps/api
npm start --prefix apps/api
```

Open `http://127.0.0.1:3000/health`. The route returns HTTP 200 with `{"status":"ok"}` when the API is running.

For an existing development database, apply the migrations it is missing. Migration 003 creates Better Auth's PostgreSQL tables and DocEnv workspace memberships. Apply it once.

When the database has no workspace, the server prints a setup link in its console. Treat it as a credential. Open it to name the workspace and enter the first admin's name, email, and password. The password must be between 12 and 128 characters. A successful submission creates the workspace, account, and admin membership together and closes setup. Restarting the API issues a replacement link while the database is empty.

Open the [web app](../web/README.md) and sign in with the admin account. Keep the same `AUTH_SECRET` across restarts to preserve existing sessions. The app origin defaults to `http://127.0.0.1:5173`. Set `APP_ORIGIN` if you run the browser app on a different origin.

- `POST /projects` accepts `{"name":"Customer application"}` with an admin session. It saves the project in that admin's workspace, gives its creator Edit access, and returns HTTP 201 with the ID and trimmed name. A missing, blank, or non-string name returns HTTP 400.
- `GET /projects` requires a session. Admins see their workspace projects, and members see projects granted to them. Each project includes `canManageInvites` and a `preview` with card IDs, coordinates, and connection endpoints for the home grid. The response includes `canCreateProject` and `canInviteToProjects` for workspace actions. Unassigned projects are excluded.
- `GET /projects/:projectId` returns the project ID, name, effective role, and document cards for an authorized session. Workspace admins have View access unless they have an Edit grant. Unavailable projects return HTTP 404.
- `GET /projects/:projectId/visual-links` requires an editor session. It returns `checked` and `documents` with pending visual links grouped by synced document. The project event stream sends a `visuals` notification to refresh an open report.
- `POST /projects/:projectId/search` accepts `{"query":"payment"}` for members with project access. It returns up to 50 title and body matches with snippets and a `hasMore` flag.
- `POST /projects/:projectId/documents` creates an Untitled document and returns its card with HTTP 201. An optional `viewport` object with integer `x`, `y`, `width`, and `height` in canvas units places and saves the card near that view’s center. `PATCH /projects/:projectId/documents/:documentId` accepts a `title` of 1–120 characters after trimming and returns the updated card. Both require Edit access.
- The title endpoint accepts an optional `previousTitle` for autosave. If another title was saved first, it returns HTTP 409 with the current title so the editor can keep the draft and let the user choose which title to save.
- `GET /projects/:projectId/documents/:documentId/content` returns Tiptap JSON and its saved `version` to View and Edit users. `PUT` on the same route requires Edit access and accepts `content` and the last known `version`. It returns the saved `version` or HTTP 409 if a different edit was saved first.
- Project details include saved card coordinates and connections. Editors use `PUT /projects/:projectId/documents/:documentId/position` with integer `x` and `y` coordinates. `PUT` and `DELETE /projects/:projectId/connections/:firstId/:secondId` add and remove an undirected connection between two documents in the project.
- Connections include a nullable `label`. Editors use `PATCH /projects/:projectId/connections/:firstId/:secondId` with `{"label":"depends on"}` to rename an existing connection. Labels accept up to 120 characters on one line. An empty string or `null` clears the label.
- Each authorized document card includes a plain-text preview of up to 140 characters from the saved body. PostgreSQL generates the preview for existing documents and keeps it current as edits are saved. Live collaboration notifies the canvas when the saved preview changes.
- `GET /projects/:projectId/events` streams canvas change notifications to authorized View and Edit sessions. On connection or notification the browser fetches the current canvas through the project details route. Notifications are scoped to one API process. Run one API process for live canvas sync.
- `GET /projects/:projectId/documents/:documentId/collaboration` returns a base64 Yjs snapshot to View and Edit sessions. Opening an existing document initializes its snapshot from saved content. `POST` on the same route accepts a base64 Yjs `update` from an Editor and commits the merged snapshot and readable content together. The `/collaboration/events` stream notifies viewers and editors to refresh their snapshot. The legacy content endpoint remains readable. Once collaboration initializes, full-content replacements return HTTP 409 to protect shared edits. Run one API process for live editing notifications.
- `PUT` and `DELETE /projects/:projectId/documents/:documentId/collaboration/presence/:clientId` register and remove an open editor tab. The server uses the signed-in account name. Editors can send a Yjs-relative `cursor`. Viewers appear in the roster with no cursor. The same collaboration stream carries `presence` snapshots. Presence expires after missed heartbeats and lives only in API memory.
- `POST /projects/:projectId/invites` accepts `{"role":"view"}` or `{"role":"edit"}` for a project in the admin's workspace. It returns HTTP 201 with the invite ID, role, expiry, and link. The database stores the token digest. Unused links expire after seven days.
- `GET /projects/:projectId/invites` lists active invites for an admin in the same workspace. Each entry contains its ID, role, and expiry.
- `DELETE /projects/:projectId/invites/:inviteId` revokes an active invite and returns HTTP 204. `POST /projects/:projectId/invites/:inviteId/replace` revokes the old link and issues a new one with the same role in one database operation. It returns HTTP 201 with the new link. Both operations return HTTP 404 for an unavailable invite.
- `POST /invites/redeem` accepts `{"token":"…"}` with a signed-in account and returns the project ID and effective role. The project grant and token redemption commit together. An existing Edit grant is preserved when accepting a View link.
- `POST /invites/register` accepts an invite token, name, email, and password. It returns HTTP 201 with the project ID and role after creating the account, granting access, and consuming the invite in one transaction. HTTP 409 means the email belongs to an existing account. The recipient can sign in and accept the same invite.

Project images are stored in PostgreSQL. Editors upload a still PNG, JPEG, or WebP as the request body of `POST /projects/:projectId/images` with its image content type. The limit is 8 MiB and 25 megapixels. The returned `src` uses the web app’s API prefix. View and Edit members can read the image. Removing an image from a document retains the file for undo and other references.

## Document sections

View and Edit sessions can read these routes under `/projects/:projectId/documents/:documentId`. Both responses include `documentId` and the decimal string `liveVersion` from the same saved state. A client should refresh its outline if the version changes between reads.

- `GET /related` returns the directly connected document IDs, titles and optional connection labels in this project. It returns no document bodies.
- `GET /passage?from=1&to=12` resolves a saved ProseMirror range of up to 16,000 positions. It returns the text, range, project, document, nearest preceding section ID when available and live version. MCP supplies `liveVersion` on retrieval. A mismatch returns 409.
- `GET /outline` returns an `outline` array in reading order. Each entry has `id`, `title`, `level` (1–6) and nested `children`. The nearest preceding heading of a lower numeric level is the parent. Skipped levels create no placeholder parents. A document without headings returns an empty array.
- `GET /sections/:sectionId` returns `section` with `id`, `title`, `level` and `parentId`, plus a ProseMirror slice as `body` (an array of nodes), `openStart` and `openEnd`. The body starts after the heading and stops at the very next heading, including a child heading. Introductory text before the first heading has no section ID. Missing sections return 404. Refresh the outline instead of matching by title.

IDs are scoped to a document. The editor stores them in Yjs heading attributes and the API validates uniqueness on save. Opening an older document or reading its sections initializes missing IDs under the document lock. This may advance the live version once without scheduling a human revision. No SQL migration is needed. Markdown import creates new identities and export omits them. Keep the rich heading block when moving a section inside DocEnv.

## SSH login

Migration 019 is required even for existing token users. SSH login requires OpenSSH with `ssh-keygen -Y verify` on the API host and `-Y sign` on the client. Set `APP_ORIGIN` to the exact web origin used by the CLI. See the [login walkthrough](../cli/README.md#can-i-use-an-ssh-key-instead).

- Include `publicKey` (one OpenSSH Ed25519 public key) in the registration request below to receive a fingerprint instead of a token secret. Revoke an existing registration before reusing its key.
- `POST /ssh/challenge` accepts `{publicKey}` and returns a random nonce. Up to ten challenges per key can remain outstanding for 90 seconds.
- `POST /ssh/verify` accepts `{nonce, signature}` and consumes the challenge even if verification fails. Sign the namespace `docenv-login-v1`, web origin and nonce separated by LF with no trailing newline, using the same namespace for OpenSSH. The returned bearer secret expires after at most one hour. Revoking the registration invalidates every associated session.

## Personal access tokens and AI permissions

Migration 017 adds personal tokens and AI policies. Use a signed-in browser session for management.

- `POST /personal-access-tokens` accepts `{"name":"Docs assistant","days":30,"projects":[{"projectId":"<uuid>","scope":"read"}]}`. Choose 1–100 distinct projects. The scope defaults to `read`. Selecting `write` requires Edit access. Lifetime defaults to 30 days and accepts 1–365 days. The 201 response contains the only copy of `secret`. PostgreSQL stores its SHA-256 digest.
- `GET /personal-access-tokens` lists your unrevoked tokens, including expired ones. `DELETE /personal-access-tokens/:id` revokes your token immediately.
- Workspace admins can use `GET /projects/:projectId/ai-policy` to inspect the project and document policies. PATCH the same route with `{"policy":"direct"}` or `{"policy":"read-only"}` for the project. Include `documentId` to set a document to `inherit` or `read-only`. Defaults are Direct and Inherit. Human editing is unaffected.

Send `Authorization: Bearer <secret>` on each request. The bearer-only `GET /whoami` returns the token owner’s `id`, `name` and token `expiresAt`. It accepts no session fallback and lists no project information. Token reads support `GET /projects`, `GET /projects/:projectId`, `POST /projects/:projectId/search` and the document GET routes for `/content`, `/passage`, `/related`, `/outline` and `/sections/:sectionId`. Project discovery returns IDs, names and effective `aiAccess`. Project detail also lists document IDs, titles and their effective access. Invalid, expired or revoked credentials return 401. Out-of-scope projects return 404. A session cookie cannot expand bearer access.

The API checks current account access on each request. A reported `write` requires an Edit grant, write scope, Direct policy and no document restriction. Section updates are the only bearer write operation. Collaboration, restore, token management and administration require human sessions.

## AI section updates

Apply migrations through 020 before starting the API. Existing write-scoped tokens can now modify eligible sections. Review tokens and AI permissions before enabling this version on a shared instance.

Use a personal bearer token with `PUT /projects/:projectId/documents/:documentId/sections/:sectionId`. Send the exact string version from GET on that section and the complete replacement body as ProseMirror blocks.

```json
{
  "expectedLiveVersion": "42",
  "body": [{"type":"paragraph","content":[{"type":"text","text":"Returns HTTP 201."}]}]
}
```

An empty array clears the body. The heading and all following headings stay intact. Only complete blocks between top-level heading boundaries are writable. New headings, changes spanning images or linked passages, unsafe anchors and invalid content return 422. The current route rejects documents with sync history. Repository ownership metadata is planned.

A change returns 200 with `changed: true`, the new `liveVersion` and `revisionId`. An identical body returns 200 with `changed: false` and the existing version. No new revision is created for a no-op. Revision metadata includes `personalTokenId` and `sectionId` for AI changes.

Missing or invalid credentials return 401, denied writes 403, unknown or out-of-scope targets 404, malformed requests 400 and stale versions 409. Re-read the latest section and reconcile before retrying. See the [walkthrough](../../docs/ai-section-updates.md).

## Document revision checkpoints

Migration 014 enables automatic capture. The first changed save on a document without history preserves the previous state as a baseline. The first change after a checkpoint starts a 10-minute window. Contributors accumulate once per user across title, body, diagram and passage-link edits. Subsequent edits keep the original deadline. A manual checkpoint captures pending contributions and clears that deadline.

The API scans on startup and every 15 seconds, using PostgreSQL deadlines and row locks. Idle documents, duplicate updates, presence and layout changes do not schedule checkpoints. History entries include contributor IDs and the list endpoint resolves current display names. The person naming a checkpoint is recorded separately.

Migration 013 adds revision storage. These session-authenticated routes use the base path `/projects/:projectId/documents/:documentId/revisions`.

- Editors can POST `{"name":"Before release"}` to capture the last server-saved title and full Yjs document. Wait for pending local saves first. The response contains checkpoint metadata and HTTP 201.
- Viewers and editors can GET up to 50 entries, newest first. When `hasMore` is true, request `?before=<last revisionNumber>` for older entries. PostgreSQL bigint counters are returned as decimal strings.
- GET `/:revisionId` under the base path returns metadata, `formatVersion` and a base64 Yjs `snapshot`. Decode in an isolated document for preview. Reading a checkpoint never changes live state.

### Restoring a revision

Migration 016 records the source revision ID even if retention later removes that revision. Deploy the updated API and web client together and reload old tabs before using restore.

1. Read the collaboration endpoint for one consistent snapshot of `state`, `title`, `liveVersion` and `generation`. Both counters are decimal strings. Include `generation` in collaboration POST and title PATCH bodies. Older clients that omit it are treated as generation 1.
2. After human confirmation, an editor can POST `{"expectedLiveVersion":"42"}` to `/:revisionId/restore` under the revisions base path. For a repository document, send `{"expectedLiveVersion":"42","visualsOnly":true}` to the same endpoint. The server checks ownership and rejects a mismatched restore mode. It replaces DocEnv drawings, uploaded images and their links while retaining the live Git title, Markdown, Mermaid and source mapping. Use the actual preview version. A 409 requires reviewing the latest version and confirming again. A 422 means the snapshot cannot be restored, for example because an uploaded image is missing.
3. HTTP 201 returns `revision`, `backupId` and the new `generation`. The transaction reuses an exact current checkpoint or creates one, replaces live state and appends a restore revision. The backup follows normal retention. External image URLs remain references.
4. On a generation change or a 409 restore conflict from a live writer, stop that session. Never reapply pending updates to the new generation. Preserve drafts locally and reconnect with an empty Y.Doc and fresh undo history.

Run the integration test from apps/api after building. Set TEST_DATABASE_URL to a PostgreSQL test database where the test can create and remove its own temporary schema.

```sh
npm run build
node --test test/document-revisions.test.mjs
```

## Revision retention

Migration 015 enables daily cleanup per workspace. The API checks for due work on startup and every minute. PostgreSQL tracks the last completed UTC day. Each transaction deletes up to 250 eligible revisions. After an interruption, the next run resumes with the remaining eligible rows.

The default policy protects every revision from the last 90 days, the latest 50 revisions of each document regardless of age, and every named checkpoint indefinitely. A revision must be older than the cutoff, outside the protected count and unnamed to be deleted. The job never deletes live documents or uploaded assets.

Workspace admins can use `/workspace/revision-retention` with their existing session.

- GET returns the current policy.
- POST previews the impact of a proposed policy such as `{"days":90,"keepLatest":50}` without changing anything. The result includes decimal strings for `count` and `snapshotBytes`. This estimates eligible snapshot payloads, not disk space reclaimed.
- PUT saves the same policy format for future cleanup batches. It does not trigger deletion. Days must be an integer from 1 to 36500 and keepLatest from 1 to 1000000. Preview before shortening either protection. Deletion is permanent.
