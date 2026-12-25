---
title: AI agents
description: "Give your coding agent a specific passage or let it find relevant project knowledge through the Model Context Protocol (MCP)."
group: Developers
order: 13
---

## Start with read access

[Connect a local MCP client](/docs/developers/#connect-an-agent) using a **Read only** token. The agent can search documents, inspect the outline and read a section. Ask for a citation so you can verify the response.

```text
Which field links to the receipt after checkout? Cite the document and section you used. Leave the document unchanged.
```

## Send a passage

Select text in the editor and choose **Send to Agent**. Add a task, then choose one of these.

- **Open in Codex** starts a draft in the Codex desktop app. Review it before sending.
- **Copy handoff** gives you text to paste into another connected agent.

The handoff contains your task and a reference to the passage. The agent reads the passage with its own access. If the reference is out of date, select the passage again.

## Allow updates deliberately

Agents start with read access. An agent can update a section only when all of these are in place.

- You have Edit access and your token has **Read and write** for the project.
- **AI permissions** is **Direct** for the project, with no Read only override on the document.
- The MCP configuration includes `--allow-writes` after the other arguments.

> [!IMPORTANT]
> The agent changes one section at a time. If anyone edited the document since the agent read it, DocEnv rejects the update and the agent must read it again. Each successful update creates a [revision](/docs/history/) you can compare and restore.

Agents cannot change a document synced from Git through DocEnv. Ask them to edit the Markdown file, then [sync it](/docs/git-sync/).

[Configure MCP](/docs/developers/), [see every agent tool](/docs/reference/#agent-tools) or [follow the example lookup](/#ai-agents).
