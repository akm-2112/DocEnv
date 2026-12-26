# DocEnv roadmap

DocEnv is a self-hosted documentation workspace. The repository stays private until the maintainer decides the 0.1 beta is ready for public release. The public launch includes a landing website and an installation guide. Customer workspaces and documents stay on each installation.

## DocEnv 0.1

Use 0.1 for the current development milestone. The first public release is the 0.1 beta. Continue with 0.x releases while early users test the core workflows and self-hosted installation. Reserve 1.0 for a stable release. The maintainer decides when each milestone is ready.

The working product includes a project canvas, live editing, diagrams, revision history, CLI, MCP and manual Git sync. See [the handoff walkthrough](docs/workflow-api-handoff.md).

## Before the 0.1 beta

The scope is frozen. A new feature joins 0.1 only if a team cannot install, use or trust DocEnv without it. The [engineering checklist](docs/0.1-beta-engineering-checklist.md) tracks the evidence for each item.

### Done

- [x] Sync Mermaid from Markdown. Diagrams appear in reading order, link to an immediately preceding paragraph and stay unlinked when they stand alone.
- [x] Run the web app, API and PostgreSQL with Docker Compose, with automatic migrations.
- [x] Recover unsaved edits in the same tab after a session expires.
- [x] Select, move and resize several canvas cards, with touch, keyboard shortcuts and personal undo and redo.

### Project canvas

- [x] Draw, label and format rectangles, ellipses and text.
- [x] Connect documents and shapes with labeled arrows.
- [x] Group documents and shapes in frames, and browse them in a side list.
- [x] Line items up with snapping and guides, and choose what sits in front.
- [x] Group documents by frame or browse them as a flat list, on the canvas and in the editor.
- [ ] Finish simplified editing on phones.

### Accounts and settings

- [x] Change your name, theme and password on the Account page.
- [x] Manage tokens and SSH keys on the Developer page.
- [x] Change or remove a teammate’s access, and deactivate an account.
- [x] Recover an account after a forgotten password.
- [x] Delete documents to Trash and restore them.
- [ ] Choose Disabled, Read only or Direct AI access for each project.
- [x] Record role, access and password recovery events in the server logs.

### Safe to install and use

- [x] Provide manual backup and restore commands. Rehearse an upgrade and a recovery.
- [x] Save large pastes, and let people download writing that cannot be saved.
- [ ] Test remote HTTPS and an installation by another team.
- [ ] Run the two-person trial on a clean installation. Verify permissions, token revocation, reconnect, history, synced ownership, conflict handling and recovery.
- [x] Run the tests automatically on every change.
- [ ] Review security, privacy, dependencies, licensing and publication history. Fix release-blocking bugs.
- [ ] Finish the [launch checklist](LAUNCH.md), README, installation guide, demo and website. The maintainer decides when to publish.

## Planned for 0.2

- **Canvas teamwork.** Live cursors, movement previews, temporary locks, following a teammate, a minimap and advanced alignment.
- **Diagrams in context.** Focus on one large diagram as you read, open it inline or in a side panel, and connect it to passages more reliably. See the [design backlog](docs/open-questions.md#design-backlog).

## Later ideas

- **Developer workflows.** CI sync, scoped repository tokens, move and conflict resolution, heading-level diagram links, team templates, terminal UX and full-text search.
- **Administration.** A project admin role, workspace-visible and restricted projects, access requests, notifications, audit history, automated backups and the remaining settings pages.
- **Canvas and reading.** Freehand drawing, images and sticky notes on the canvas, a diagram gallery, pinning and personal reading preferences.
- **Knowledge and study.** Personal annotations, shared study spaces, broader file support and optional semantic search.

The 0.2 and later items are directions to evaluate against user feedback, without promised release dates.
