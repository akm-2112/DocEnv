---
title: Connect a repository
description: "Set up DocEnv in your own Git repository, so your team can publish its Markdown and AI agents can read the project’s documents."
group: Developers
order: 13
---

## Install the CLI

> [!NOTE]
> You need Go 1.25 or newer and access to a running [DocEnv server](../getting-started/install.md). You don’t need Go to run the server.

```bash
go install github.com/akm-2112/DocEnv/apps/cli/cmd/docenv@main
docenv version
```

Run the first command again to update. If your terminal can’t find `docenv`, add Go’s program folder to your PATH.

```bash
export PATH="$PATH:$(go env GOPATH)/bin"
```

> [!WARNING]
> DocEnv is not on npm. The package named `docenv` there is a different project.

## Sign in

[Create a token](../workspace/access.md#give-a-tool-access) for the project. **AI read** is enough for searching, reading and previewing a sync. Publishing needs **Publish from Git**.

```bash
docenv login --server https://docs.example.com
```

Check the server address, then paste the token into the hidden prompt. The CLI stores it in your operating system’s credential store. Use HTTPS for any server that is not on your own computer.

## Set up your repository

Open a terminal in the repository you want to connect and use your own server address. Select the project, review the sync folder and branch, then confirm. The first command only shows a preview.

```bash
docenv init --server https://docs.example.com --dry-run
docenv init --server https://docs.example.com
docenv status
docenv whoami
```

> [!TIP]
> If your repository has a `docs` folder, press Enter to sync it, or type `skip`. To set a skipped folder later, run `docenv init` again.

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
