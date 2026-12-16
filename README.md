# Documentation platform — planning

An open-source, self-hosted documentation platform for people and AI, with a visual canvas at the center of each project.

Built for company-wide documents and files across departments and fields. Software engineering is an initial use case, not the limit of the product.

The product name is undecided. This repository contains the planning documents and a local prototype of the shared canvas and collaborative editor.

## Start here

- [Product vision](docs/product-vision.md): purpose, agreed direction, and proposed experiences.
- [Decision log](docs/decisions.md): decisions confirmed during discussion.
- [Version 1 UI and UX decisions](docs/version-1-ui-ux.md) for the workspace, canvas, editor, and motion.
- [Open questions](docs/open-questions.md): proposals and questions still to explore.
- [Revision history architecture](docs/revision-history.md) describes the current save path and proposed recovery design.
- [How an AI agent updates one section](docs/ai-section-updates.md) walks through permissions, conflicts and recovery.
- [Build and run the Go CLI](apps/cli/README.md) covers help, version, offline project status, personal token and SSH login, interactive setup, document search and reading, tests and startup measurements.
- [CLI and MCP walkthrough](docs/cli-and-mcp.md) explains the Go executable, team setup and performance goals. [Connect a local MCP client](apps/cli/README.md#how-do-i-connect-an-mcp-client) to try the read tools.
- [AI integration and repository sync](docs/ai-and-repository-sync.md) covers standards, publishing routes and the planned trial with DocEnv’s own docs.
- [API documentation walkthrough](docs/workflow-api-handoff.md): one complete workflow and the gaps it exposes.
- [Collaboration prototype](prototype/README.md): how to try the canvas and editor in two browser sessions.
- [Version 1 technical proposal](docs/version-1-technical-proposal.md): candidate stack and validation checks.

## How we work

Discuss the product gradually and build module by module. Distinguish confirmed decisions from ideas, examples, and unresolved questions. Update these documents as discussions produce new decisions; do not silently turn a proposal into a requirement.

The founder's company will be the first practical use case, but the product is intended for other organizations and individuals as well.

## License direction

MIT is the agreed software license. Before distributing the software, add the standard MIT `LICENSE` file with the confirmed copyright holder. Documents that users create or upload are not automatically covered by the platform's software license.

Last updated: 2026-11-23.
