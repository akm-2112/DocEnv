# DocEnv

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="apps/site/public/logo-dark.svg">
  <img src="apps/site/public/logo-light.svg" alt="DocEnv logo" width="260">
</picture>

**Docs that stay current for your team and your AI agents.**

[Website](https://docenv.vercel.app) · [Guides](https://docenv.vercel.app/docs/) · [Install](https://docenv.vercel.app/docs/install/) · [Roadmap](ROADMAP.md)

DocEnv is an open source, self-hosted home for project documentation. Update a Markdown file in Git, run one command, and your teammates see the new version at the same link.

> [!NOTE]
> DocEnv is in development and has no release yet. The first one will be a 0.1 beta. Expect rough edges, and try it with sample documents.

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
- **See the whole project.** Move, resize and connect documents on a shared canvas, with undo and touch support.
- **Look back safely.** Compare revisions and restore an earlier version of a document written in DocEnv. For synced files, recover the text through Git and use **Restore visuals** for drawings and images added in DocEnv. **Visual link health** lists drawings and images that lost their passage.

You run DocEnv on your own server, with your documents in PostgreSQL.

## Try it locally

You need Docker with Compose v2 and OpenSSL. The CLI also needs the latest patch release of Go 1.25 or newer.

```sh
git clone https://github.com/akm-2112/DocEnv.git && cd DocEnv
./scripts/init-env.sh                  # create the secrets once
docker compose up -d --wait            # builds from source until the beta is published
docker compose logs api | grep 'DocEnv setup:' | tail -1
```

1. Open the one-time setup link on the same computer and create the first admin account. The [installation guide](documentation/getting-started/install.md) covers ports, restarts and HTTPS.
2. Sign in at `http://127.0.0.1:8080` and create a project.
3. [Install the CLI and connect a repository](documentation/developers/developers.md), then [publish your Markdown](documentation/developers/git-sync.md).
4. Optionally, [connect an AI agent through MCP](documentation/developers/developers.md#connect-an-agent).

This setup is for evaluation with sample documents. [Back it up](documentation/getting-started/backup.md) before you upgrade. To work on the code, run the [API](apps/api/README.md) and [web app](apps/web/README.md) directly with Node.js 22 and PostgreSQL.

## Learn more

- **Using DocEnv:** [Start here](documentation/getting-started/start.md), [is it for you?](documentation/getting-started/fit.md), [installation](documentation/getting-started/install.md), [server settings](documentation/getting-started/settings.md), [backup and upgrades](documentation/getting-started/backup.md), [project canvas](documentation/workspace/canvas.md), [projects and access](documentation/workspace/access.md), [history and recovery](documentation/workspace/history.md), [Git sync](documentation/developers/git-sync.md), [AI agents](documentation/developers/ai-agents.md), [CLI and MCP reference](documentation/developers/reference.md) and [troubleshooting](documentation/resources/troubleshooting.md)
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

## License, security and contributing

DocEnv uses the [MIT license](LICENSE). Report a security problem [privately](SECURITY.md), and read [how to contribute](CONTRIBUTING.md) before you open a pull request. Documents you create or upload remain separate from the software license.

## Built with

Drawings are powered by [Excalidraw](https://github.com/excalidraw/excalidraw). DocEnv also relies on Mermaid, Tiptap, Yjs, React and Fastify. See [third-party notices](THIRD_PARTY_NOTICES.md) for credits and licenses.

## How it was made

DocEnv is designed and maintained by Aung Kyaw Moe. The code and guides were written with help from AI models, including GPT-6.3 Astra in Codex and Claude Opus 5.6 in Claude Code. The product decisions, and the responsibility for what ships, are mine.
