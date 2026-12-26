---
title: Developer setup
description: "Use the Go CLI to connect a Git repository and the local MCP server to bring project documentation into your editor."
group: Developers
order: 13
---

## Build the CLI

> [!NOTE]
> You need the DocEnv source code, the latest patch release of Go 1.25 or newer and access to a running [DocEnv server](../getting-started/install.md).

```bash
cd apps/cli
go build -trimpath -o bin/docenv ./cmd/docenv
./bin/docenv version
```

Use the resulting binary’s absolute path or put it on your PATH as `docenv` for the following commands.

## Sign in

[Create a token](../workspace/access.md#give-a-tool-access) for the project. **AI read** is enough for searching, reading and previewing a sync. Publishing needs **Publish from Git**.

```bash
docenv login --server https://docs.example.com
```

Check the server address, then paste the token into the hidden prompt. The CLI stores it in your operating system’s credential store. Use HTTPS for any server that is not on your own computer.

## Map a repository

From the target repository, substitute your own server address. Select the project, review the sync folder and branch, then confirm the mapping.

```bash
docenv init --server https://docs.example.com --dry-run
docenv init --server https://docs.example.com
docenv status
docenv whoami
```

> [!IMPORTANT]
> When setup asks for the sync folder, type its name, such as `docs`. Pressing Enter skips it, and `docenv sync` can’t publish until you set one.

Already skipped it? Add this to `.docenv/config.json`, with a comma after the entry before it.

```json
"sync": { "directory": "docs", "branch": "main", "includeReadme": false }
```

Setup also asks whether to add the [DocEnv skill](ai-agents.md#add-the-docenv-skill) and [writing standard](../workspace/writing-standard.md) for your agent. Press Enter for the recommended choice or pick **Skip**. Nothing is saved until you confirm at the end.

The mapping lives in `.docenv/config.json`. It contains no credentials. For a shared server, commit this file and any skill files so teammates get the same setup.

## Connect an agent

Start with a read-only credential. In a client that supports local MCP servers, use this example and replace both absolute paths.

```json
{
  "mcpServers": {
    "docenv": {
      "command": "/absolute/path/to/docenv",
      "args": [
        "mcp",
        "--repo",
        "/absolute/path/to/checkout"
      ]
    }
  }
}
```

The client starts the process over standard input and output.

> [!DANGER]
> Keep access tokens out of shared configuration files. A committed token can give anyone with repository access the same permissions as the agent.

See every command and agent tool in the [CLI and MCP reference](reference.md), [try a read-only question](ai-agents.md) or [preview a Markdown sync](git-sync.md).
