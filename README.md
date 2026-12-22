# DocEnv

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="apps/site/public/logo-dark.svg">
  <img src="apps/site/public/logo-light.svg" alt="DocEnv logo" width="260">
</picture>

**Docs that stay current for your team and your AI agents.**

DocEnv is an open source, self-hosted home for project documentation. Update a Markdown file in Git, run one command, and your teammates see the new version at the same link.

> [!NOTE]
> DocEnv 0.1 is in private development. Expect rough edges and manual setup. The source will be released under the MIT license.

## Why DocEnv?

Writing API docs is the easy part. Then an endpoint changes, and you send another Markdown file to a teammate and explain which copy is current.

With DocEnv, you change the file where you already work and publish it:

```sh
git commit -am "Add receiptUrl to the checkout response"
docenv sync --dry-run   # preview what will change
docenv sync             # publish it
```

Your teammate opens the link they already have. The earlier version stays in the revision history.

## What can it do?

- **Sync Markdown from Git.** Git stays the source for those files. Updating a file keeps its document link, history and place on the canvas.
- **Write together.** Create documents in DocEnv and edit them live with your teammates.
- **Give AI agents the right context.** Agents connect through MCP to search and read the sections you allow. If you turn on writes, they can update one section at a time, and an outdated edit is rejected.
- **Keep diagrams beside the text.** Link Mermaid diagrams, [Excalidraw](https://github.com/excalidraw/excalidraw) drawings and images to the passage they explain.
- **See the whole project.** Arrange and connect documents on a shared canvas.
- **Look back safely.** Compare revisions and restore an earlier version of a document written in DocEnv. Revert synced files through Git.

You run DocEnv on your own server, with your documents in PostgreSQL.

## Try it locally

You need Node.js 22, PostgreSQL with `psql`, and Go 1.25 or newer for the CLI.

1. [Set up the database and start the API](apps/api/README.md). The console prints a one-time link for creating the first admin account.
2. [Start the web app](apps/web/README.md) and create a project.
3. [Build the CLI and connect a repository](apps/cli/README.md#how-do-i-connect-my-repository), then [publish your Markdown](apps/cli/README.md#how-do-i-publish-markdown).
4. Optionally, [connect an AI agent through MCP](apps/cli/README.md#how-do-i-connect-an-mcp-client).

A simpler Docker Compose setup is on the [roadmap](ROADMAP.md).

## Learn more

- **Using DocEnv:** [Start here](documentation/getting-started/start.md), [Git sync](documentation/developers/git-sync.md) and [AI agents](documentation/developers/ai-agents.md)
- **Where it is going:** [Roadmap](ROADMAP.md) and [product vision](docs/product-vision.md)
- **How it is built:** [Decision log](docs/decisions.md), [Git sync and AI design](docs/ai-and-repository-sync.md), [CLI and MCP](docs/cli-and-mcp.md), [revision history](docs/revision-history.md) and [open questions](docs/open-questions.md)

## Repository layout

| Path | Contents |
| --- | --- |
| `apps/web` | React web app |
| `apps/api` | Fastify API and PostgreSQL migrations |
| `apps/cli` | Go CLI and MCP server |
| `apps/site` | Public website |
| `documentation` | User guides |
| `docs` | Product decisions and design notes |
| `prototype` | The original canvas and editor experiment |

## License

DocEnv will be released under the MIT license. The `LICENSE` file will be added before the public release. Documents you create or upload remain separate from the software license.

## Built with

Drawings are powered by [Excalidraw](https://github.com/excalidraw/excalidraw). DocEnv also relies on Mermaid, Tiptap, Yjs, React and Fastify. See [third-party notices](THIRD_PARTY_NOTICES.md) for credits and licenses.
