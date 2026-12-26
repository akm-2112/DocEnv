# DocEnv API

`src/app.ts` sets up Fastify and registers routes. `src/server.ts` starts the HTTP listener. Keeping those separate lets us exercise the routes without opening a port.

For Docker Compose use the [self-hosting guide](../../docs/self-hosting.md). For a new local development database with PostgreSQL and Node.js 22, run these commands from the repository root. Replace the example URL and keep the generated secret stable.

```sh
export DATABASE_URL='postgresql://postgres@127.0.0.1:5432/docenv'
export AUTH_SECRET="$(openssl rand -hex 32)"
npm ci --prefix apps/api
npm run build --prefix apps/api
npm run migrate --prefix apps/api
npm start --prefix apps/api
```

Stop old writers and take a verified backup before applying migration 021. It moves coordinates from documents to canvas objects, materializes legacy fallback positions and preserves undirected lines. Deploy the API and web client together and refresh open tabs. Earlier clients lack the required versions. Rolling back requires restoring the pre-upgrade database with the corresponding code.

Run migrations again before starting updated code. The runner refuses databases previously migrated manually. Keep those on their existing manual workflow and skip the runner. Never clear a database to bypass this check.

Use `/health` for process status and `/ready` for database readiness. First setup uses the private link printed in API logs. Enter the workspace and admin details with a 12–128 character password. Restarting before setup replaces the token.

Open the [web app](../web/README.md) and sign in with the admin account. Keep the same `AUTH_SECRET` across restarts to preserve existing sessions. The app origin defaults to `http://127.0.0.1:5173`. Set `APP_ORIGIN` if you run the browser app on a different origin.

- `POST /projects` accepts `{"name":"Customer application"}` with an admin session. It saves the project in that admin's workspace, gives its creator Edit access, and returns HTTP 201 with the ID and trimmed name. A missing, blank, or non-string name returns HTTP 400.
- `GET /projects` requires a session. Admins see their workspace projects, and members see projects granted to them. Each project includes `canManageInvites` and a `preview` with card IDs, coordinates, and connection endpoints for the home grid. The response includes `canCreateProject` and `canInviteToProjects` for workspace actions. Unassigned projects are excluded.
- `GET /projects/:projectId` returns the project ID, name, effective role, and document cards for an authorized session. Workspace admins have View access unless they have an Edit grant. Unavailable projects return HTTP 404.
- `GET /projects/:projectId/visual-links` requires an editor session. It returns `checked` and `documents` with pending visual links grouped by synced document. The project event stream sends a `visuals` notification to refresh an open report.
- `POST /projects/:projectId/search` accepts `{"query":"payment"}` for members with project access. It returns up to 50 title and body matches with snippets and a `hasMore` flag.
- `POST /projects/:projectId/documents` creates an Untitled document and returns its card with HTTP 201. An optional `viewport` object with integer `x`, `y`, `width`, and `height` in canvas units places and saves the card near that view’s center. Send `position` with integer `x` and `y` instead to place it exactly there. `PATCH /projects/:projectId/documents/:documentId` accepts a `title` of 1–120 characters after trimming and returns the updated card. Both require Edit access.
- The title endpoint accepts an optional `previousTitle` for autosave. If another title was saved first, it returns HTTP 409 with the current title so the editor can keep the draft and let the user choose which title to save.
- `GET /projects/:projectId/documents/:documentId/content` returns Tiptap JSON and its saved `version` to View and Edit users. `PUT` on the same route requires Edit access and accepts `content` and the last known `version`. It returns the saved `version` or HTTP 409 if a different edit was saved first.
- Project details include object centers, UUID versions and connections. Editors use `PUT /projects/:projectId/documents/:documentId/position` with integer `x` and `y` coordinates and the `version` captured at drag start. For an atomic move, send an array of 1–1000 distinct `{id, x, y, version}` objects to `PUT /projects/:projectId/canvas/positions`.
- Each connection has an ID, version, `first` and `second` ends, `direction`, `route`, `style` and a nullable `label`. An end is `{id}` when attached to a canvas object or `{x, y}` when free. See [arrows](#project-drawings) for changes.
- Each authorized document card includes a plain-text preview of up to 140 characters from the saved body. PostgreSQL generates the preview for existing documents and keeps it current as edits are saved. Live collaboration notifies the canvas when the saved preview changes.
- `GET /projects/:projectId/events` streams canvas change notifications to authorized View and Edit sessions. On connection or notification the browser fetches the current canvas through the project details route. Notifications are scoped to one API process. Run one API process for live canvas sync.
- `GET /projects/:projectId/documents/:documentId/collaboration` returns a base64 Yjs snapshot to View and Edit sessions. Opening an existing document initializes its snapshot from saved content. `POST` on the same route accepts a base64 Yjs `update` from an Editor and commits the merged snapshot and readable content together. The collaboration request allows 3 MiB of JSON including base64 overhead. The merged Yjs snapshot remains limited to 2 MiB including metadata. HTTP 413 can mean either limit was exceeded. A merged-state rejection returns `DOCUMENT_TOO_LARGE` and rolls back the write. The `/collaboration/events` stream notifies viewers and editors to refresh their snapshot. The legacy content endpoint remains readable. Once collaboration initializes, full-content replacements return HTTP 409 to protect shared edits. Run one API process for live editing notifications.
- `PUT` and `DELETE /projects/:projectId/documents/:documentId/collaboration/presence/:clientId` register and remove an open editor tab. The server uses the signed-in account name. Editors can send a Yjs-relative `cursor`. Viewers appear in the roster with no cursor. The same collaboration stream carries `presence` snapshots. Presence expires after missed heartbeats and lives only in API memory.
- `POST /projects/:projectId/invites` accepts `{"role":"view"}` or `{"role":"edit"}` for a project in the admin's workspace. It returns HTTP 201 with the invite ID, role, expiry, and link. The database stores the token digest. Unused links expire after seven days.
- `GET /projects/:projectId/invites` lists active invites for an admin in the same workspace. Each entry contains its ID, role, and expiry.
- `DELETE /projects/:projectId/invites/:inviteId` revokes an active invite and returns HTTP 204. `POST /projects/:projectId/invites/:inviteId/replace` revokes the old link and issues a new one with the same role in one database operation. It returns HTTP 201 with the new link. Both operations return HTTP 404 for an unavailable invite.
- `POST /invites/redeem` accepts `{"token":"…"}` with a signed-in account and returns the project ID and effective role. The project grant and token redemption commit together. An existing Edit grant is preserved when accepting a View link.
- `POST /invites/register` accepts an invite token, name, email, and password. It returns HTTP 201 with the project ID and role after creating the account, granting access, and consuming the invite in one transaction. HTTP 409 means the email belongs to an existing account. The recipient can sign in and accept the same invite.

Project images are stored in PostgreSQL. Editors upload a still PNG, JPEG, or WebP as the request body of `POST /projects/:projectId/images` with its image content type. The limit is 8 MiB and 25 megapixels. The returned `src` uses the web app’s API prefix. View and Edit members can read the image. Removing an image from a document retains the file for undo and other references.

## Members

These routes need a browser session and migration 028. Changes need a workspace admin.

- `GET /workspace/members` lists people with `role`, `joinedAt` and `active`. Only admins also see deactivated people and each person's projects.
- `PATCH /workspace/members/:userId` accepts one of `{"role":"admin"}`, `{"role":"member"}`, `{"active":false}` or `{"active":true,"projects":["…"]}`. Nobody can change their own row, so an active admin always remains.
- Deactivating ends the person's sessions, revokes their tokens and SSH keys and blocks sign-in. Their work, name and project grants stay. Reactivating brings back only the listed projects, as a member. Credentials stay revoked.
- Deactivating or demoting an admin also revokes the unused invite links they created.
- `GET /projects/:projectId/members` lists who can open a project. Admins also get `others`, the workspace members who cannot.
- `PUT /projects/:projectId/members/:userId` with `{"role":"view"}` or `{"role":"edit"}` adds a person or changes their access. `DELETE` removes them. Open tabs update or close at once.

Workspace admins can read every project in the workspace. Each change is logged with an `event`, `actor` and `target`, without names or emails.

`workspace_memberships` is a view of active members over `membership_records`. Query the view for access checks.

## Sign-in limit

With `NODE_ENV=production`, each visitor gets three sign-in or password-change attempts per 10 seconds, then HTTP 429. Visitors are told apart by network address, so people behind one office connection may share a limit. An IPv6 /64 network counts as one visitor. The address is not saved with the session.

Set `DOCENV_PROXY_HOPS` to the number of proxies between visitors and the API. The default is 0, which ignores `X-Forwarded-For`. Each proxy must append the address it sees to that header and reach the API over a private network. Too low a number makes everyone share one limit. Too high a number lets visitors fake their address.

## Password recovery

These routes need migration 029.

- `POST /workspace/members/:userId/password-reset` returns a `url` and `expiresAt`. It needs an admin's browser session and works for active members who were never an admin.
- `POST /password-resets/check` with `{"token":"…"}` returns the account's `name` and `email`.
- `POST /password-resets/redeem` with a `token` and `password` (12–128 characters) sets the password and returns 204.

A link works once and lasts 15 minutes. A new link replaces the old one. The database stores only the token digest. Using a link ends every session and revokes the person's tokens and SSH keys. It stops working if the person becomes an admin or is deactivated, or if its maker is no longer an admin.

Recover an admin from the server. Set `DATABASE_URL` and `APP_ORIGIN` as for the API, then run `npm run -s reset-password -- you@example.com` in `apps/api` and open the printed link. Without an email it lists the workspace admins.

## Your account

These routes need a browser session and only affect the signed-in user. Send `X-DocEnv-User` with the expected user ID to reject a change if another tab signed in as someone else.

- `GET /account` returns `name`, `email`, `joinedAt`, `admin` and the number of `otherSessions`.
- `PATCH /account` with `{"name":"Ada"}` changes the display name. The email is fixed.
- `POST /account/password` with `currentPassword` and `newPassword` (12–128 characters) returns 204. It ends every session of this user and gives this browser a new one. Personal tokens and SSH keys keep working.
- `DELETE /account/sessions` ends the user's other sessions.

Production mode allows three password attempts in 10 seconds. The API does not read a client IP yet, so all users share that limit, for sign-in as well.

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

- `POST /personal-access-tokens` accepts `{"name":"Docs assistant","days":30,"projects":[{"projectId":"<uuid>","scope":"read","publish":false}]}`. Choose 1–100 distinct projects. For tokens and SSH keys, choose `none` (Git only), `read` (default) or `write`. Both `write` and independent `publish: true` require Edit access. Lifetime defaults to 30 days and accepts 1–365 days. The 201 response contains the only copy of `secret`. PostgreSQL stores its SHA-256 digest.
- `GET /personal-access-tokens` lists your unrevoked tokens, including expired ones. `lastUsedAt` is null if never used, is accurate to about five minutes and needs migration 027. `DELETE /personal-access-tokens/:id` revokes your token immediately.
- Workspace admins can use `GET /projects/:projectId/ai-policy` to inspect the project and document policies. PATCH the same route with `{"policy":"direct"}`, `{"policy":"read-only"}` or `{"policy":"disabled"}` for the project. Include `documentId` to set a document to `inherit` or `read-only`. Defaults are Read only and Inherit. Disabled prevents agent reads and writes. Human editing is unaffected.

Send `Authorization: Bearer <secret>` on each request. The bearer-only `GET /whoami` returns the token owner’s `id`, `name` and token `expiresAt`. It accepts no session fallback and lists no project information. Token reads support `GET /projects`, `GET /projects/:projectId`, `POST /projects/:projectId/search` and the document GET routes for `/content`, `/passage`, `/related`, `/outline` and `/sections/:sectionId`. Project discovery returns IDs, names and effective `aiAccess`. Project detail also lists document IDs, titles and their effective access. Invalid, expired or revoked credentials return 401. Out-of-scope projects return 404. A session cookie cannot expand bearer access.

The API checks current account access on each request. A reported `write` requires an Edit grant, write scope, Direct policy and no document restriction. Repository preview returns source metadata and `canPublish` for any valid project grant. Publishing checks current Edit membership and the project publish grant on each file, independently of AI and document policy. Collaboration, restore, token management and administration require human sessions.

## AI section updates

Apply migration 030 and upgrade the CLI alongside the API. Existing projects retain their policies. Only existing write grants on Direct projects receive publish permission during migration. Changing policy later leaves these grants unchanged.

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

## Document trash

Back up, apply migration 026 and deploy the API and web client together. The migration renames the table to `document_records` and adds a `documents` view that hides deleted documents, so search, links, history, AI access, Git sync and the canvas cannot return them. Later migrations must alter `document_records` and recreate the view for a new column.

Editors use a browser session. Personal tokens cannot reach these routes. Every ID in a request must qualify or nothing changes.

- `POST /projects/:projectId/trash` with `{"documents":["<id>"]}` deletes up to 1,000 documents. It returns 403 when Git still owns one of them and 409 when one is already gone.
- `GET /projects/:projectId/trash` returns `documents` with `id`, `title`, `trashedAt`, `expiresAt` and `trashedBy`, and `canDelete`.
- `POST /projects/:projectId/trash/restore` takes the same body as deletion.
- `DELETE /projects/:projectId/trash/:documentId` permanently deletes one document and its revisions. It requires a workspace admin with Edit access.

Restoring keeps the ID, link, content, visuals, history, position and size. The document joins the frame around it. A connection returns when its other end exists, or waits in Trash with its other document. A document whose Git file is missing reconnects unless Git has published that path again.

An hourly job permanently deletes documents after 30 days. The period is fixed in 0.1. Uploaded images stay in project storage.

### Canvas gestures

The batch positions route also accepts paired integer `width` (160–4096) and `height` (78–4096) in canvas units. Omit both to preserve size, or send both as null to restore automatic document sizing. The entire batch succeeds or fails together.

Send `Prefer: return=representation` to receive HTTP 200 and the committed `versions` array of ID/version pairs for layout changes.

### Project drawings

Apply migration 022 before starting the updated API. Project details for browser sessions include a separate `drawings` array. Send a same-origin Edit session request to `PUT /projects/:projectId/canvas/drawings` with an array of `{id, version, drawing}` changes. Use a fresh UUID and null version to create, the observed version to update, or a null drawing and observed version to delete. Each batch contains one operation type and commits atomically. A stale version returns 409. With `Prefer: return=representation`, the response contains the resulting versions. A deletion returns an empty versions array.

Migration 023 lets connections attach to any canvas object or end at a free point. Existing lines keep their IDs, labels and versions and stay undirected. Deploy the API and web client together. The earlier `/connections/:firstId/:secondId` route is gone.

To change arrows, send `{drawings, connections}` to the same endpoint. Each connection row is `{id, version, connection}` and follows the same create, update and delete rules. `direction` is `none`, `forward`, `reverse` or `both`, `route` is `straight` or `elbow`, and labels accept up to 120 characters on one line. Two objects can share one connection. A second one returns 409, as does an end that no longer exists.

Removing a drawing must list its attached connections in the same request. If the request misses one, such as an arrow a teammate just added, nothing changes and the response is 409.

Apply migration 024 before starting an API with frames. It adds frame membership and document update times. Deploy the API and web client together. A frame is a drawing with `kind: "frame"`, a one-line name of 1–120 characters and sides up to 20,000 units. Documents and drawings report `frameId`, which is null outside a frame. Documents also report `createdAt` and `updatedAt`. Canvas moves do not change `updatedAt`.

The positions route accepts an optional `frameId` to join a frame, or null to leave one. Omit it to keep the current frame. A target that is not a frame returns 409. To create or remove a frame together with its membership changes, add `moves` to `{drawings, connections}` with rows in the positions format. Removing a frame must list every member. If one is missing, nothing changes and the response is 409. Updated connections can also carry `moves` without drawings, so a frame and the free arrow ends inside it move in one request.

Apply migration 025 before starting an API with layers. It renumbers each canvas once and keeps the visible order: frames, drawings, then documents. Afterwards documents, rectangles, ellipses and text share one order by `zIndex`, then ID. Frames have their own order behind them. The positions route accepts an optional integer `zIndex`. Omit it to keep the current layer. Values can be negative, and new items are spaced 1,024 apart. Deploy the API and web client together.

A drawing contains kind, integer center x/y, width, height, zIndex, plain label and a validated named style. Rectangles, ellipses and text use 32–4096 units per side. Position batches can include cards and drawings together. Document cards retain their previous minimums and automatic sizing. Drawing changes never grant document access.
