# DocEnv roadmap

DocEnv is a self-hosted documentation workspace. The repository stays private until the maintainer decides V1 is ready for public release. The public launch includes a landing website and an installation guide. Customer workspaces and documents stay on each installation.

## DocEnv 0.1

Use 0.1 for the current development milestone. Continue with 0.x releases until the maintainer is satisfied with the core workflows and self-hosted installation. Reserve 1.0 for the first public release. These milestones do not create Git tags.

The working product includes a project canvas, live editing, diagrams, revision history, CLI, MCP and manual Git sync. See [the handoff walkthrough](docs/workflow-api-handoff.md).

## Before 1.0

- [ ] Finish Markdown sync for Mermaid. Show diagrams in reading order, link an immediately preceding paragraph, leave standalone diagrams unlinked and verify repeat sync. Discuss heading-level links separately.
- [ ] Run the two-person trial on a clean installation. Verify read and edit permissions, token revocation, reconnect, history, synced ownership, conflict handling and recovery.
- [ ] Package the app with Docker Compose. Document configuration, migrations, CLI setup, upgrades, backup and a tested restore.
- [ ] Review security, privacy, dependencies, licensing and publication history. Fix release-blocking bugs.
- [ ] Finish the [launch checklist](LAUNCH.md), README, installation guide, demo and website. The maintainer decides when to publish.

## After 1.0 · proposed priorities

- **Developer workflows.** CI sync, scoped repository tokens, move and conflict resolution, team templates, terminal UX and full-text search.
- **Visual experience.** Explore one large contextual diagram, pinning, a gallery, inline and side-panel views, and personal reading preferences. Revisit the editor and an infinite project canvas with drawing, images, shapes, notes and frames. See the [design backlog](docs/open-questions.md#design-backlog).
- **Knowledge and study.** Explore personal annotations, shared study spaces, broader file support and optional semantic search.

These are directions to evaluate against user feedback, without promised release dates.
