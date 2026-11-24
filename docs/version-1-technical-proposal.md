# Version 1 technical proposal

React, Tiptap, and Yjs are confirmed under D068. D069 confirms Vite, Node.js, TypeScript, Fastify, and an initial deployment with one app and PostgreSQL. React Flow, Hocuspocus, Better Auth, and Docker Compose are candidates. [Confirmed decisions](decisions.md) govern Version 1 scope.

| Area | Proposed choice | Reason |
| --- | --- | --- |
| Browser app | TypeScript, React, Vite | The signed-in workspace, canvas, and editor can run in the browser. Vite was used for the prototype. |
| Project canvas | [React Flow](https://reactflow.dev/learn/customization/custom-nodes) | Custom document cards, drag interactions, and connection handles. Validate the zoom transition to the editor and restore the previous view on exit. |
| Document editor | [Tiptap](https://tiptap.dev/docs/editor/extensions/functionality/collaboration) | Builds on the prototype's visual editor and collaboration extensions. Validate [Markdown import and export](https://tiptap.dev/docs/editor/markdown) against real sample documents. |
| Live updates | [Yjs with self-hosted Hocuspocus](https://tiptap.dev/docs/hocuspocus/getting-started/overview) | Yjs handled shared state in the prototype. Hocuspocus is a candidate replacement for the demo WebSocket server and provides hooks for connection authorization and persistence. |
| Application server and sign-in | Node.js and [Fastify](https://fastify.dev/docs/latest/Guides/Getting-Started/), with [Better Auth](https://better-auth.com/docs/authentication/email-password) as the sign-in candidate | The application owns workspace setup, invitation redemption, and project permissions. The auth library can supply email-and-password sign-in and sessions. Validate that account creation requires a valid invitation or first-admin setup link. |
| Durable storage and deployment | PostgreSQL, initially deployed alongside one app instance with Docker Compose | Store accounts, projects, permissions, invitations, and collaboration state in one database. Persist the [Yjs binary state](https://tiptap.dev/docs/hocuspocus/server/extensions/database) so editing can resume after restart. |

The first deployment can use one application origin for the browser app, HTTP API, and WebSocket connections. Keep project access and document access under server control. Give canvas state and each document separate collaboration rooms so a canvas connection carries only the card metadata and previews the current user is permitted to see. Markdown is the import and export format. Yjs state preserves the live editing session across restarts.

Run three focused checks to validate the proposed integrations:

1. Open a document from a React Flow card, animate into the editor with canvas visible, and return to the same pan and zoom. Verify that a second session sees shared card updates independently of its own view.
2. Redeem a single-use Edit or View invite. Verify that an Editor can co-edit, a Viewer can read, and the server blocks write attempts from a Viewer and connections from an uninvited account. Restart and verify persistent edits and canvas layout.
3. Import representative Markdown with headings, nested lists, links, images, and code blocks, edit it visually, and export it. Compare content and formatting to define which features Version 1 preserves.

The current two-session prototype proves live collaboration, cursor presence, and persistence in its own stack. These checks are for the proposed production wiring and have yet to run.
