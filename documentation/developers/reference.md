---
title: CLI and MCP reference
description: "Every docenv command, the repository settings file and the tools an AI agent can use."
group: Developers
order: 16
---

New to the CLI? Start with [Developer setup](/docs/developers/). Add `--help` to any command to see its options in the terminal.

## Account commands

| Command | What it does |
| --- | --- |
| `docenv login` | Sign in with a token, or with `--ssh` for an SSH key |
| `docenv whoami` | Check your saved login with the server |
| `docenv logout` | Remove the saved login from this computer. The token still works until you revoke it. |

| Option | Meaning |
| --- | --- |
| `--server` | The DocEnv address, for all three commands. A connected repository supplies it for you. |
| `--ssh` | For `login`. Use a registered Ed25519 key. The login lasts up to an hour. |
| `-i` | For `login --ssh`. The path to another key. The default is `~/.ssh/id_ed25519`. |
| `--token-stdin` | For `login`. Read the token from a pipe. Needs `--server`. |

## Repository commands

Run these inside a Git repository.

| Command | What it does |
| --- | --- |
| `docenv init` | Choose a project, save the settings file and optionally add the agent skill |
| `docenv status` | Show the local settings without contacting the server |
| `docenv sync` | Publish Markdown from the current commit |
| `docenv agents install <name>` | Add the [writing standard](/docs/writing-standard/), templates and [agent skill](/docs/ai-agents/#add-the-docenv-skill): `codex`, `claude`, `generic` or `templates` |
| `docenv version` | Show the installed version |

| Option | Meaning |
| --- | --- |
| `--dry-run` | For `init`, `sync` and `agents install`. Preview without changing anything. |
| `--working-tree` | For `sync`. Use the files on disk, including files Git does not track yet. |
| `--server` | For `init`. The DocEnv address. |
| `--project` | For `init`. The project ID. |
| `--agents` | For `init`. Add agent instructions without being asked, such as `codex,claude`. |

## Document commands

These use the project your repository is connected to.

| Command | What it does |
| --- | --- |
| `docenv docs list` | List documents and their IDs |
| `docenv docs search "<text>"` | Find titles and text |
| `docenv docs outline <document-id>` | Show the headings and their section IDs |
| `docenv docs read <document-id>` | Read a document. Add `--section <id>` for one section. |
| `docenv docs update <document-id>` | Replace the text of one section |

An update needs `--section`, `--expected-live-version` from your last read, and either `--file <blocks.json>` or `--clear`. The file is a JSON list of editor blocks, not Markdown.

> [!WARNING]
> An update replaces everything between that heading and the next one. Include every block you want to keep.

## Scripts and exit codes

Add `--json` for structured output, or `--quiet` with `sync` and `docs` for none. With `init` and `agents install`, `--json` only previews.

| Exit code | Meaning |
| --- | --- |
| `0` | It worked |
| `1` | Something went wrong. The message is on standard error. |
| `2` | Someone changed the document since you read it. Read it again before you retry. |

## Repository settings file

`docenv init` writes `.docenv/config.json`. It holds no passwords or tokens.

```json
{
  "version": 1,
  "server": "https://docs.example.com",
  "projectId": "your-project-id",
  "repositoryId": "your-repository-id",
  "relatedProjects": [],
  "sync": {
    "directory": "docs",
    "branch": "main",
    "includeReadme": false
  }
}
```

| Field | Meaning |
| --- | --- |
| `projectId` | The project this repository publishes to |
| `repositoryId` | Identifies this repository. Never change it, or DocEnv treats your files as new. |
| `relatedProjects` | Other project IDs that agents may read, but not change |
| `sync.directory` | The folder with your Markdown |
| `sync.branch` | The branch your team agreed to publish from. DocEnv does not check it. Sync reads the branch you have checked out. |
| `sync.includeReadme` | Also publish the `README.md` at the top of the repository |

## Agent tools

`docenv mcp` starts the MCP server for your agent. It is not a command you use by hand. See [how to connect it](/docs/developers/#connect-an-agent).

| Tool | What the agent gets |
| --- | --- |
| `list_projects` | The connected project and its related projects |
| `list_documents` | Document IDs, titles and access |
| `search_documents` | Titles and text that match a phrase |
| `related_documents` | Documents connected on the canvas, without their content |
| `read_outline` | Headings and section IDs |
| `read_section` | One section and its version |
| `read_passage` | The exact text from **Send to Agent** |
| `read_document` | The whole document |
| `update_section` | Replaces one section. Only with `--allow-writes`. |

| Option | Meaning |
| --- | --- |
| `--repo` | The path to the connected repository. The default is the current folder. |
| `--allow-writes` | Adds `update_section`, for the connected project only |

`--allow-writes` alone gives no permission. The agent also needs [Edit access, a write token and a project that allows it](/docs/ai-agents/#allow-updates-deliberately).
