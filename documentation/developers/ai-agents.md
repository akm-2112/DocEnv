---
title: AI agents
description: "Give your coding agent a specific passage or let it find relevant project knowledge through the Model Context Protocol (MCP)."
group: Developers
order: 6
---

## Start with read access

Connect a local MCP client using a scoped read-only credential. The agent can search documents, inspect the outline and read a section. Ask for a citation so you can verify the response.

```text
Which field links to the receipt after checkout? Cite the document and section you used. Leave the document unchanged.
```

## Send a passage

Select text in the editor and choose **Send to Agent**. Add a task and share the generated reference with your connected agent. If the reference is stale, select the passage again.

## Allow updates deliberately

> [!IMPORTANT]
> Direct updates require write permission. The agent supplies the section ID and current version. If another editor changed the document, the agent must reread it before retrying. Successful updates create a revision.

[Configure MCP](/docs/developers/) or [follow the example lookup](/#ai-agents).
