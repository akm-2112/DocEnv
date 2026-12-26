---
title: AI agents
description: "Give your coding agent a specific passage or let it find relevant project knowledge through the Model Context Protocol (MCP)."
group: Developers
order: 15
---

## Start with read access

[Connect a local MCP client](developers.md#connect-an-agent) using a token with **AI read**. The agent can search documents, inspect the outline and read a section. Ask for a citation so you can verify the response.

```text
Which field links to the receipt after checkout? Cite the document and section you used. Leave the document unchanged.
```

## Add the DocEnv skill

A skill teaches your agent how to work with DocEnv and which [writing standard](../workspace/writing-standard.md) to follow. `docenv init` offers it when you [connect a repository](developers.md#set-up-your-repository). If you skipped it, preview the files, then add them.

```bash
docenv agents install codex claude --dry-run
docenv agents install codex claude
```

Name only the agent you use if you don’t need both. Your own text in `AGENTS.md` and `CLAUDE.md` stays. Commit the new files so your team gets them too.

Then call the skill and say what you want.

| Agent | Example |
| --- | --- |
| Claude Code | `/docenv write a guide for signing in` |
| Codex | `$docenv write a guide for signing in` |

You can also ask in your own words, such as “document this feature”. More things to try after the name:

- `check docs/refunds.md against our standard`
- `find which field links to the receipt`
- `sync`

The agent writes a Markdown file, shows what will be published and sends it with [Git sync](git-sync.md). Say “local draft only” to keep it on your computer. Read what the agent wrote before you rely on it.

## Send a passage

Select text in the editor and choose **Send to Agent**. Add a task, then choose one of these.

- **Open in Codex** starts a draft in the Codex desktop app. Review it before sending.
- **Copy handoff** gives you text to paste into another connected agent.

The handoff contains your task and a reference to the passage. The agent reads the passage with its own access. If the reference is out of date, select the passage again.

## Allow updates deliberately

Agents start with read access. An agent can update a section only when all of these are in place.

- You have Edit access and your token has **AI read and write** for the project.
- **AI permissions** is **Direct** for the project, with no Read only override on the document. New projects start as **Read only**. A workspace admin changes this on the Projects page, in the project’s actions menu.
- The MCP configuration includes `--allow-writes` after the other arguments.

> [!IMPORTANT]
> The agent changes one section at a time. If anyone edited the document since the agent read it, DocEnv rejects the update and the agent must read it again. Each successful update creates a [revision](../workspace/history.md) you can compare and restore.

To keep agents out of a project completely, a workspace admin can set **AI permissions** to **Disabled**. This also stops people from reading documents through the CLI, which then says that AI access is off. [Git sync](git-sync.md) and editing in the browser still work.

Agents cannot change a document synced from Git through DocEnv. Ask them to edit the Markdown file, then [sync it](git-sync.md).

[Configure MCP](developers.md), [see every agent tool](reference.md#agent-tools) or [follow the example lookup](https://docenv.vercel.app/#ai-agents).
