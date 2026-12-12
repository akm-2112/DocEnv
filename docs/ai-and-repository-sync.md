# AI integration and repository sync

Planning notes for the work after the Version 1 editor trial. Updated 2026-12-13.
The CLI, token API, sync and MCP tools described here are planned features.

## Write once, share with the team

A developer asks an agent to document a booking API. The agent writes Markdown once using the team's template. The sync client sends the finished file to the linked DocEnv project and returns a document link. A frontend developer opens that link with their existing project access. Moving the file content into DocEnv requires no second AI generation.

## Agreed direction

| Where people edit | How updates reach DocEnv |
| --- | --- |
| Repository Markdown | One-way sync creates a read-only document in DocEnv. Contributors edit the source in Git. |
| DocEnv | People edit collaboratively. Authorized agents can later publish directly through MCP. Updates must preserve newer edits. |

A single project can contain both kinds of documents. For example, Travel can receive Markdown from travel-backend, travel-frontend and travel-mobile alongside a product brief written in DocEnv. Each file gets an ordinary card. Keep the source repository and file path as metadata. Sync must preserve existing card positions, connections and share links.

### Standards

Start with documentation templates and agent instructions. Apply workspace defaults, then project overrides, then repository overrides. Keep coding standards, rules, architecture blueprints and project boilerplates for later.

For example, a workspace API template could require the HTTP method and endpoint, authentication, parameters, example request, success response and error responses. A Laravel repository could add validation and resource conventions. These sections are customizable.

## Proposed implementation sequence

1. Add revocable personal tokens and document APIs. Check the user's current access, project scope and operation scope on every request. A sync token should only create or update its mapped repository's documents. Keep credentials out of Git. Sync never grants company-wide access.
2. Add CLI setup and one-way sync. Setup should preserve existing AGENTS.md instructions, install a DocEnv SKILL.md and configure the project, repository and documentation directory. Send only opted-in Markdown files. A local draft stays local. Report success only after server confirmation and retain the source for retry on failure.
3. Add MCP tools for authorized discovery, reading and direct publishing. For editable DocEnv documents, fetch the latest version and check it again before writing. Stop on unresolved conflicts.
4. Allow CI to run the same sync after a push or merge. Decide the branch policy and credentials before enabling automation. Avoid sending the same update through two publishing routes.

## File identity and updates

Confirmed 2026-12-13 in D073–D074. Look up each source by project ID, stable repository ID and repository-relative path. Use the content hash to skip unchanged files. Different paths may contain identical text.

| Source change | Sync behavior |
| --- | --- |
| New file | Create a document unless it is a pending rename candidate. |
| Content or title changed | Update the existing document in place. Preserve its URL, history, canvas position and connections. |
| File missing | Mark the source as missing and retain the document. Never delete it automatically. |
| File moved or renamed | Use matching hashes to suggest a move within the same repository and project. Ask before resolving ambiguous matches. Reconnect the original document to the confirmed path. |

Open questions include how to handle a file moved and edited in the same commit, and when a scan is complete enough to mark a source missing.

## First trial with DocEnv's own documentation

Run this trial once one-way sync is implemented. Use a disposable local DocEnv project and a temporary copy of this repository's docs directory for edits.

- Preview the Markdown files to send. Check that credentials, source code and unrelated files are excluded.
- Sync the docs. Open the decision log, the API handoff and this plan. Check headings, tables, lists, relative links and access from a second account.
- Move two cards and connect them. Repeat the same sync. Expect no duplicate cards or content changes.
- Edit one copied Markdown file and sync again. Verify only that document changes and its URL, position and connections survive reload.
- Rename a copied file and reconnect it. Check the original URL and canvas connections. Try two identical candidates and verify sync asks before choosing. Remove a copied file and verify the document stays readable with its source marked missing.
- Map a second test repository with the same relative path. Verify its card is separate. Check that a DocEnv-authored document with the same title stays untouched.
- Verify repository content is read-only in DocEnv. Try a revoked token and a different project. Expect no writes. Retry after an interrupted send and check for duplicates.
- Record results and gaps here before enabling any automatic sync.
