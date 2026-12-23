# Version 1 technical proposal

React, Tiptap, and Yjs are confirmed under D068. D069 confirms Vite, Node.js, TypeScript, Fastify, and an initial deployment with one app and PostgreSQL. D128 confirms the existing React and SVG canvas. See the [engineering checklist](0.1-beta-engineering-checklist.md) for Compose trial results. [Confirmed decisions](decisions.md) govern Version 1 scope.

## Current implementation

`apps/` contains the Version 1 implementation. The first admin can set up the workspace, sign in, and create and list workspace projects from the React app. PostgreSQL stores the projects. The local API gates project routes to the Workspace admin while teammate invitations and project access grants are developed.

`prototype/` is a separate reference that demonstrates shared card placement, connections, editing, and cursors with demo identities. Use it to compare behavior as each feature is built in the app. Its browser entry point, shared project snapshot, and development WebSocket server belong to the experiment.

## Current collaboration implementation

As of 2026-12-13, the app uses HTTP updates and server-sent events with PostgreSQL-backed Yjs state. The Hocuspocus and WebSocket references below are earlier candidate designs. See [revision history architecture](revision-history.md) for the current save path and proposed next steps.

## Repository layout

| Path | Responsibility |
| --- | --- |
| `apps/web/src/` | React pages and interactions. Currently contains the workspace project list. Add canvas and editor code here as those features arrive. |
| `apps/web/vite.config.ts` | Local development server and API proxy. |
| `apps/api/src/app.ts` | Fastify app setup and current routes. Add feature modules when a feature outgrows the app file. |
| `apps/api/src/server.ts` | Process startup and environment configuration. |
| `apps/api/migrations/` | Numbered PostgreSQL migrations. Add a migration for each schema change after the baseline. |
| `docs/` | Product decisions, release scope, and technical proposals. |
| `prototype/` | Standalone collaboration experiment. |

The two apps have separate npm manifests and lockfiles for now. Shared packages can be introduced when both apps need the same code at runtime or build time.

## Code conventions

- Use strict TypeScript and small, named functions. Keep infrastructure startup separate from application setup so routes can be exercised without binding a port.
- Keep HTTP request validation and access checks on the server. Use explicit response fields and parameterized SQL. The browser consumes the API through `/api/` in development.
- Keep credentials in the local runtime environment. API configuration and commands are in the [API README](../apps/api/README.md). Browser setup is in the [web README](../apps/web/README.md).
- Keep each commit independently reviewable. Summarize what changed and how it was exercised at its real entry point.

## Moving from the prototype to Version 1

| Prototype behavior | Proposed Version 1 approach |
| --- | --- |
| One demo project with identities from query parameters | Workspace and project records in PostgreSQL, with identities from authenticated sessions and invitations. |
| Canvas and editor state share one demo room | Separate project canvas and per-document sync. Check identity and access before subscribing, and enforce write permissions on the server. |
| A local file stores the demo state | Persist collaboration state in PostgreSQL. Keep transient presence and cursors separate from durable document content. |
| A zoom transition opens an editor on the canvas | Reimplement the interaction in React. Preserve the opening transition, visible canvas, full-screen option, and return to the prior canvas view. |

For document conversion, the current proposal is to **import Markdown into the editor's document structure and export it back to Markdown**. Persist Yjs state for ongoing collaboration. Verify that headings, nested lists, links, images, and code blocks survive an import–edit–export round trip. Handling unsupported syntax and storing or exporting image assets still need decisions.

Before expanding beyond the project list, review the [workspace and project-access model](version-1-workspace-model.md). Before integrating the sync server, verify that the same access rules work over HTTP and WebSockets. Keep deployment and migration tooling provisional until the fresh-install and restart trial.

## Candidate integrations

| Area | Proposed choice | Reason |
| --- | --- | --- |
| Browser app | TypeScript, React, Vite | The signed-in workspace, canvas, and editor can run in the browser. Vite was used for the prototype. |
| Project canvas | [React and SVG](project-canvas.md) | Custom document cards, drag interactions, and connection handles. Validate the zoom transition to the editor and restore the previous view on exit. |
| Document editor | [Tiptap](https://tiptap.dev/docs/editor/extensions/functionality/collaboration) | Builds on the prototype's visual editor and collaboration extensions. Validate [Markdown import and export](https://tiptap.dev/docs/editor/markdown) against real sample documents. |
| Live updates | [Yjs with self-hosted Hocuspocus](https://tiptap.dev/docs/hocuspocus/getting-started/overview) | Yjs handled shared state in the prototype. Hocuspocus is a candidate replacement for the demo WebSocket server and provides hooks for connection authorization and persistence. |
| Application server and sign-in | Node.js and [Fastify](https://fastify.dev/docs/latest/Guides/Getting-Started/), with [Better Auth](https://better-auth.com/docs/authentication/email-password) as the sign-in candidate | The application owns workspace setup, invitation redemption, and project permissions. The auth library can supply email-and-password sign-in and sessions. Validate that account creation requires a valid invitation or first-admin setup link. |
| Durable storage and deployment | PostgreSQL, initially deployed alongside one app instance with Docker Compose | Store accounts, projects, permissions, invitations, and collaboration state in one database. Persist the [Yjs binary state](https://tiptap.dev/docs/hocuspocus/server/extensions/database) so editing can resume after restart. |

The first deployment can use one application origin for the browser app, HTTP API, and WebSocket connections. Keep project access and document access under server control. Give canvas state and each document separate collaboration rooms so a canvas connection carries only the card metadata and previews the current user is permitted to see. Markdown is the import and export format. Yjs state preserves the live editing session across restarts.

Run three focused checks to validate the proposed integrations:

1. Open a document from a document card, animate into the editor with canvas visible, and return to the same pan and zoom. Verify that a second session sees shared card updates independently of its own view.
2. Redeem a single-use Edit or View invite. Verify that an Editor can co-edit, a Viewer can read, and the server blocks write attempts from a Viewer and connections from an uninvited account. Restart and verify persistent edits and canvas layout.
3. Import representative Markdown with headings, nested lists, links, images, and code blocks, edit it visually, and export it. Compare content and formatting to define which features Version 1 preserves.

## Remaining Version 1 work

1. **Run the full two-person acceptance trial.** Start from a fresh workspace and exercise invitations, View and Edit access, live canvas and document changes, cursors, reconnecting, and persistence across a restart.
2. **Polish UI, UX, and animation.** Use the [agreed UI and UX decisions](version-1-ui-ux.md) for the workspace, canvas, and editor. Verify transitions, keyboard focus, reduced motion, and layouts on smaller screens.
3. **Prepare the first self-hosted release.** Package the app, document installation and upgrades, and verify a fresh setup and restart using the release artifacts.
