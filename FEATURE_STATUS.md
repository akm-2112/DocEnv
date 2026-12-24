# DocEnv shared feature status

**0.1 · Private development** — Technical baseline through `7b1c636`. The maintainer decides when to release. MIT is the intended license. Verify the license file and third-party notices before announcing distribution.

Use this sheet to check claims for guides, demos and launch copy. **Local** means implemented in the development checkout. **Partial** means only the listed scope works. **Planned** means the capability should be described as future work. Evidence links point to implementation, tests or operating instructions. This is not a fresh release certification.

## Technical status · Codex

**Public beta readiness — hold.** The [engineering audit and checklist](docs/0.1-beta-engineering-checklist.md) records a successful local three-role trial and small database restore. Same-tab [draft recovery](apps/web/src/document-draft.ts) now handles session expiry. Refreshing or closing the tab loses pending work. Packaged recovery and access management remain open.

| Area | Status | Current behavior and limits | Evidence |
| --- | --- | --- | --- |
| Workspace and access | Local | Initial admin setup, project invitations and View/Edit grants. A shared document link still requires access. | [API setup](apps/api/README.md), [invites](apps/api/src/project-invites.ts) |
| Settings and administration | Planned | The 0.1 beta scope covers Account, Developer, Workspace members and Project members, plus the finished Trash. Project Admin and visibility policies are deferred. Workspace admins currently inherit project reads. | [Settings design](docs/0.1-settings.md), [current access checks](apps/api/src/app.ts) |
| Project canvas | Local | Arrange and connect document cards, preview content and search within a project. Pan, zoom and background preferences are personal. | [Canvas](apps/web/src/project-canvas.tsx), [viewport](apps/web/src/canvas-viewport.tsx) |
| Canvas foundation | Local | Migration 021 preserves legacy cards and lines. Version checks protect atomic moves, labels and deletion of lines. Tested with PostgreSQL and two browser sessions. Upgrade API and web together. | [Tests](apps/api/test/canvas.test.mjs), [upgrade notes](apps/api/README.md) |
| Canvas interactions | Local | Multi-select, move, resize, keyboard and touch gestures, and per-tab undo/redo for layout and connections. Chrome desktop and phone emulation tested. Public controls guide needs updating. | [Web guide](apps/web/README.md), [interaction tests](apps/web/test/canvas-interactions.test.mjs) |
| Canvas drawings | Local | Draw, label, format, move and resize rectangles, ellipses and text. Typed text stays open after a conflicting edit or failed save, but clears on reload or session expiry. Tested with two editors, a viewer and phone emulation. Needs migration 022. | [Drawing tools](apps/web/src/canvas-drawing.tsx), [web tests](apps/web/test/canvas-drawings.test.mjs), [API](apps/api/src/canvas-drawings.ts) |
| Canvas arrows | Local | Draw arrows between documents and shapes or to free points. Reconnect ends, set direction, route, color, stroke and label. Arrows follow moved objects and are restored with a deleted shape. Tested with two editors, a viewer and phone emulation. Free arrows do not move with a group yet. Needs migration 023. | [Arrows](apps/web/src/canvas-arrows.ts), [web tests](apps/web/test/canvas-arrows.test.mjs), [API](apps/api/src/canvas-connections.ts) |
| Canvas frames and document list | Local | Group items in named frames that move together. Browse documents by frame or as a flat list, on the canvas and in the full-screen editor. Removing a frame keeps its contents. Tested with two editors, a viewer and phone emulation. Needs migration 024. | [Frames](apps/web/src/canvas-frames.ts), [document list](apps/web/src/document-explorer.tsx), [web tests](apps/web/test/canvas-frames.test.mjs), [API tests](apps/api/test/canvas.test.mjs) |
| Canvas polish | Local | Snapping with guides and an optional grid, one layer order for documents and shapes, 10–400% zoom, click-to-place documents, a view menu and a one-row header with project and account menus. Tested with two editors, a viewer and phone emulation. Copy, cut, paste and duplicate for drawings, context menus and long press, and free arrows that move with their frame. Also checked in a WebKit view and with 2,000 items. Firefox and physical phones are untested. Needs migration 025. | [Snapping](apps/web/src/canvas-snap.ts), [layers](apps/web/src/canvas-stack.ts), [copy](apps/web/src/canvas-copy.ts), [web tests](apps/web/test/canvas-polish.test.mjs), [API tests](apps/api/test/canvas.test.mjs) |
| Canvas verification | Local | Two-session conflicts, access changes, lost connections, restarts, an upgrade from `084b317`, backup, restore and rollback, and 2,000 items. The canvas shows a lost connection and offers a version-checked retry. Packaged services, Firefox and physical phones are untested here. | [Evidence](docs/0.1-beta-engineering-checklist.md), [API tests](apps/api/test/canvas.test.mjs) |
| Document trash | Local | Editors delete and restore documents, alone or with drawings. Links, history, frames and connections return. Documents are deleted forever after 30 days, or earlier by a workspace admin with Edit access. Git-owned documents are protected. Tested with two editors, a viewer and phone emulation. No administrative log or retention setting yet. Needs migration 026. | [API](apps/api/src/document-trash.ts), [API tests](apps/api/test/document-trash.test.mjs), [web](apps/web/src/project-trash.tsx) |
| Canvas expansion | Planned | Keep live canvas previews and minimap for 0.2. Public guides should describe current behavior until verified. | [Design](docs/project-canvas.md), [release gates](docs/0.1-beta-engineering-checklist.md) |
| Collaborative documents | Local | Live editing, cursors, formatting, tables and Markdown import/export for DocEnv documents. Markdown support has format limits. | [Editor](apps/web/src/document-content.tsx), [Markdown](apps/web/src/document-markdown.tsx) |
| Git sync | Local | Preview with `docenv sync --dry-run` and publish with `docenv sync`. Git controls synced title, text and embedded Mermaid. Sync is manual. | [CLI guide](apps/cli/README.md), [sync tests](apps/api/test/repository-sync.test.mjs) |
| Mermaid from Git | Local | Top-level fences appear in source order. An immediately preceding paragraph gets a link. Standalone diagrams stay unlinked. Repeating unchanged sync avoids duplicate revisions. | [Mermaid tests](apps/api/test/repository-diagrams.test.mjs) |
| Drawings and images | Local | Editors can draw, import Excalidraw and upload images in the synced document panel. These visuals stay in DocEnv across syncs. | [Visual tests](apps/api/test/repository-visuals.test.mjs) |
| Passage review | Local | Exact and high-confidence wording matches reconnect locally. Editors review uncertain links from the project’s **Visual link health** control. It checks synced documents. | [Matcher tests](apps/api/test/passage-match.test.mjs), [project report](apps/api/src/visual-link-health.ts) |
| History and recovery | Local | Timeline, checkpoints, comparison, retention and confirmed restore with backup and conflict checks. Synced documents offer **Restore visuals**. Recover Git text through Git. | [History guide](docs/revision-history.md), [restore](apps/api/src/revision-restore.ts) |
| CLI and AI agents | Partial | Go CLI, SSH or personal token login, local stdio MCP, scoped reads, passage handoff and opt-in version-checked section writes. Agents cannot restore revisions. | [CLI and MCP](apps/cli/README.md), [section tests](apps/api/test/section-updates.test.mjs) |
| Self-hosting | Partial | Local Compose trial on macOS arm64 passed setup, 20 automatic migrations and restart with persistent data. Build the CLI separately. Independent installation, remote HTTPS, backup and upgrade tests remain open. | [Installation](docs/self-hosting.md), [migration tests](apps/api/test/migrations.test.mjs), [CLI](apps/cli/README.md) |
| Further work | Planned | Automatic Git publishing, inline and contextual diagram reading in the app, freehand project canvas and personal study annotations. No release commitment. | [Open questions](docs/open-questions.md), [decisions](docs/decisions.md) |

## Public experience and handoff · Claude

The local checkout contains website and public guide drafts. Verify that files are included in the intended release branch before linking to them. Website demonstrations alone do not establish app support.

| State | Owner | Next action |
| --- | --- | --- |
| Open | Claude | Reconcile the root roadmap’s unfinished Mermaid sync item with the tested behavior above. Heading-level linking is a separate proposal. |
| Open | Claude | Explain **Restore visuals** alongside Git recovery in the root README and public guides. Include the project review shortcut for unresolved passages. |
| Open | Codex | Record clean-install and recovery trial evidence before recommending production deployment. |

## Keeping this current

- Codex updates affected technical rows after behavior changes. Include a test or implementation link, limitations and any copy that needs attention.
- Claude updates the public handoff with affected pages and verification results. Close a handoff when the work is verified. Flag discrepancies for technical review.
- Both contributors read the latest diff before editing this file and preserve each other’s entries. Follow the [ownership and Git rules](AGENTS.md) and [Claude instructions](CLAUDE.md).
