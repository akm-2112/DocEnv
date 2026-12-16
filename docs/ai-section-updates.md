# How does an AI agent update just one section?

Imagine you’ve changed the checkout endpoint in your Laravel project. You give your coding agent this task.

> Update the success response for creating a checkout. Leave the request example and refund docs alone.

**DocEnv supports this edit through the [Go CLI](../apps/cli/README.md#how-do-i-update-one-section) and the HTTP API.** Use a scoped personal token or [SSH login](../apps/cli/README.md#can-i-use-an-ssh-key-instead). The [local MCP server](../apps/cli/README.md#how-do-i-connect-an-mcp-client) exposes the same operation when started with `--allow-writes`.

## 1. Where do I give the agent access?

Open the workspace, click the **key icon**, and choose **New token**. Give it a recognizable name, such as “Checkout docs on my laptop”. Select **Read and write** for the checkout project and leave unrelated projects at **No access**.

Copy the secret once into a credential manager. The database stores a hash. Keep the secret out of chat, Git, project instructions and agent skill files. Your client sends it in the Authorization header over HTTPS on a deployed server.

**Already issued a write token?** That scope now allows direct updates. Revoke unused tokens or switch the project to Read only before sharing this build.

| Check | Who controls it? | What allows a write? |
| --- | --- | --- |
| Account | Workspace administrator | You have Edit access today |
| Token | You | The token is valid and includes write access for this project |
| Project | Workspace administrator | Project menu → AI permissions → Direct |
| Document | Workspace administrator | The document inherits Direct |

All four must allow the change. If a teammate needs to edit a document while AI can only read it, set that document to **Read only** under AI permissions. Human editing stays available.

## 2. How does it find the right Response section?

The agent reads the outline. Imagine the document looks like this.

```text
Checkout API
├── Create checkout
│   ├── Request
│   └── Response       ← update this one
│       └── Examples
└── Refund
    └── Response
```

Both headings say “Response”. Their parents tell the agent which one you mean. Each heading has its own stable ID. The agent uses that ID to read the section and gets its body and the document’s live version.

The body starts after **Response** and ends before **Examples**. The agent sends the complete replacement for that body. Anything omitted from the body will be removed, so it needs to keep details you still want. An empty array clears the body.

## 3. What does the agent actually send?

Suppose the section read returned version `"42"` and the old body was a single sentence. The agent sends a PUT to the same section URL with this JSON.

```json
{
  "expectedLiveVersion": "42",
  "body": [
    {
      "type": "paragraph",
      "content": [
        { "type": "text", "text": "Returns HTTP 201 with the new checkout ID." }
      ]
    }
  ]
}
```

This is the editor’s structured format. The [API reference](../apps/api/README.md#ai-section-updates) lists the route and response fields. Turning Markdown into these blocks is a future client task.

## 4. What if someone else is editing?

Suppose a teammate corrects the refund example while your agent is working.

```text
Agent reads Response                   version 42
Teammate saves the refund correction   version 43
Agent submits its version 42 edit      409 Conflict
```

**Nothing from the stale request is saved.** Even an edit elsewhere in the document changes the version. The agent should read the latest section, compare it with what it read earlier and reconcile any changes. If it cannot tell which information is correct, it should ask you. Simply replacing the version number could overwrite a teammate’s work.

The check covers changes that have reached the server. Unsent edits in another tab are still local. Live editors continue to merge through Yjs.

| If the API returns… | What should the agent do? |
| --- | --- |
| 401 | Stop and check the credential. |
| 403 | Stop. Check account access, token scope and AI policy. |
| 404 | Refresh the authorized outline. Never guess a replacement by title. |
| 422 | Check the blocks. Leave edits involving protected visuals or unsupported boundaries to a person. |

This first version edits complete blocks between headings at the document level. It preserves unchanged blocks at the beginning and end of the section. If the changed span contains an image or a diagram-linked passage, the request stops. The same applies to a heading inside a table or quote. Ordinary nested outline levels such as H2 and H3 work.

## 5. How do I see or undo the change?

Open the full-screen document, choose **Revision history** and filter by **AI updates**. Select the entry to preview the result. **Compare** shows the selected version against the current document. To see what a just-completed AI edit changed, select the entry immediately before it and compare that with the current document.

DocEnv saves any pending human work first. It then saves the updated document and an immediate AI revision together. The history records the person, token ID and section ID. If the history write fails, the change rolls back. An identical submission at the current version creates no extra revision.

Only a human with edit access can restore. **Restore applies to the whole document**, including its visuals. If teammates have edited other sections since the AI update, consider correcting just that passage manually. Restore also keeps a backup of the current state.

## Where does SSH fit?

When we build the CLI, SSH login will be another way to identify the developer. The same permission checks will still apply. For now, use a scoped personal token. Git credentials alone do not grant DocEnv access.
