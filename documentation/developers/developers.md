---
title: Developer setup
description: "Use the Go CLI to connect a Git repository and the local MCP server to bring project documentation into your editor."
group: Developers
order: 4
---

## Build the CLI

> [!NOTE]
> These steps are for private 0.1 testers with a source checkout, Go 1.25 or newer and access to a running DocEnv server.

```bash
cd apps/cli
go build -trimpath -o bin/docenv ./cmd/docenv
./bin/docenv version
```

Use the resulting binary’s absolute path or put it on your PATH as `docenv` for the following commands.

## Map a repository

From the target repository, substitute your own server address. Select the project, review the sync folder and branch, then confirm the mapping.

```bash
docenv init --server https://docs.example.com --dry-run
docenv init --server https://docs.example.com
docenv status
docenv whoami
```

The mapping lives in `.docenv/config.json`. Credentials are stored separately in your operating system’s credential store.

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

[Try a read-only question](/docs/ai-agents/) or [preview a Markdown sync](/docs/git-sync/).
