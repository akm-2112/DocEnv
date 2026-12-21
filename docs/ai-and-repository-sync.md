# AI integration and repository sync

Planning notes for the work after the Version 1 editor trial. Updated 2026-12-14.
Personal tokens, scoped reads, AI policies and [section updates](ai-section-updates.md) are available locally. The [local CLI](../apps/cli/README.md) supports help, version, offline project status, SSH and personal token authentication and [interactive initialization](../apps/cli/README.md#how-do-i-connect-my-repository). The CLI also supports [document discovery and section reads](../apps/cli/README.md#how-do-i-find-one-passage). [Local MCP tools](../apps/cli/README.md#how-do-i-connect-an-mcp-client) support scoped reads and opt-in section updates. [Sync previews](../apps/cli/README.md#how-do-i-preview-repository-sync) are available. [Manual publishing](../apps/cli/README.md#how-do-i-publish-markdown) uses a scoped personal login. Dedicated repository tokens remain planned.

## Write once, share with the team

A developer asks an agent to document a booking API. The agent writes Markdown once using the team's template. The sync client sends the finished file to the linked DocEnv project and returns a document link. A frontend developer opens that link with their existing project access. Moving the file content into DocEnv requires no second AI generation.

## Agreed direction

| Where people edit | How updates reach DocEnv |
| --- | --- |
| Repository Markdown | Contributors edit text and embedded Mermaid in Git. DocEnv editors can add their own visuals alongside the read-only source. |
| DocEnv | People edit collaboratively. Authorized agents can later publish directly through MCP. Updates must preserve newer edits. |

A single project can contain both kinds of documents. For example, Travel can receive Markdown from travel-backend, travel-frontend and travel-mobile alongside a product brief written in DocEnv. Each file gets an ordinary card. Keep the source repository and file path as metadata. Sync must preserve existing card positions, connections and share links.

### Standards

Start with documentation templates and agent instructions. Apply workspace defaults, then project overrides, then repository overrides. Keep coding standards, rules, architecture blueprints and project boilerplates for later.

For example, a workspace API template could require the HTTP method and endpoint, authentication, parameters, example request, success response and error responses. A Laravel repository could add validation and resource conventions. These sections are customizable.

### How agents select a template

Confirmed in D080. Templates are optional. Apply the first applicable rule.

1. Follow the user's explicit instruction, including a request to skip templates.
2. When updating an existing document, honor its template metadata, for example `template: api`.
3. Otherwise, use the task description to choose a suitable template. Use ordinary Markdown if none fits.

Use a lightweight index of template identifiers, names and descriptions. For example, an agent documenting a booking endpoint can identify the API template from its description and load only that template and its applicable overrides. Selection happens when writing. Sync can transfer existing Markdown without asking an agent to classify it.

## Markdown metadata

Confirmed in D081. Accept optional YAML front matter with `title`, `template`, `tags` and `description`. Use the first heading when the title is missing, then the filename if there is no heading. Use the first paragraph for the preview when no description is supplied. Keep metadata out of the rendered body. Sync must accept existing Markdown without rewriting it or adding internal IDs, timestamps or hashes.

## Visuals and repository sync

Keep diagrams in the Markdown file as top-level `mermaid` fences. On sync, DocEnv displays each diagram in the Diagrams panel in source order and links it to the paragraph immediately above it. To create a standalone diagram, put it at the start of the document or directly after a heading. Blank lines between Markdown blocks are fine.

Move, edit or delete the fence in Git and sync again to rebuild the diagrams and links. The Markdown stays intact in Git. The manual importer also extracts Mermaid fences, but leaves the links for the editor to choose. Sync rejects image embeds and does not upload separate attachments.

### Adding visuals without changing Git

Project editors can open **Diagrams → +** on a synced document and choose **Draw diagram**, **Import Excalidraw** or **Upload image**. Use a PNG, JPEG or WebP file up to 8 MiB and 25 megapixels. Select a passage and click the link button on the visual. Viewers can inspect the result. The title, text, Mermaid diagrams and their original links remain Git-owned.

DocEnv stores drawings and image references in the shared document, with image bytes in project storage. A new sync carries those visuals into the next revision without uploading anything to Git. Deleting a visual from the panel removes its live links. Historical snapshots can still display it.

### Checking visual links across a project

On the canvas, select **Visual link health** beside Search. Project editors see the number of synced documents checked and a list of unresolved passage links grouped by document. Each entry shows the visual, a passage excerpt when available and the number of suggestions. Standalone visuals and historical revisions are excluded.

Select an entry to open that specific review in the Diagrams panel. Close the document to return to the list. If a teammate repairs a link while the list is open, it disappears from the list automatically.

### Restoring passage links after sync

Sync and **Restore visuals** look for the selected text in the current document. Nearby words and headings help distinguish duplicates. If no exact match remains, DocEnv compares sentences and paragraphs locally using the Dice coefficient over overlapping groups of three characters. No text leaves the server for matching.

An automatic similarity match requires at least 32 normalized characters, 20 distinct character groups, a score of at least 0.86 and a lead of at least 0.10 over the runner-up. Changes to numbers and selected English terms such as “not” and “must” require review. These thresholds measure wording, not meaning. A substantial rewrite may have no suggestion.

In **Diagrams**, expand **Needs relinking → Review passage**. Editors can compare up to three suggestions with the original, choose **Show in document** to inspect the location, then **Use passage** to reconnect. Alternatively, select text in one paragraph and choose **Link selected text**, or **Remove link** to keep the visual on its own. Each unresolved link has its own review. A pending review stays open across syncs until an editor resolves it.

For unresolved passages up to 1,024 UTF-16 units, DocEnv saves the original selection with the link to refresh suggestions after later syncs. Older unresolved links without saved text and longer selections may need manual selection. Similarity matching skips selections longer than 4,096 normalized units. Inline placement, local Mermaid on synced documents and other attachment types remain planned.

## Essential context and search

D116 gives project administrators control over [which documents agents consider first](cli-and-mcp.md#how-does-an-agent-know-what-to-read-first). Filter the list and every subsequent search or read by current account access and token scope. Use document versions to identify stale results. Keep ordinary document content separate from trusted agent instructions.

### Search architecture

D117 confirms the planned default. The [current search implementation](../apps/api/src/document-search.ts) still matches literal substrings in titles and document text.

- **Default** — Use indexed PostgreSQL full-text search. Retain literal matching for API paths, error codes and identifiers. The base installation must work without pgvector, model downloads or external AI services.
- **Optional** — When an administrator enables semantic search and configures an embedding provider, combine [pgvector](https://github.com/pgvector/pgvector#hybrid-search) matches with full-text results. Generate embeddings for changed sections in the background. Keep full-text search available while indexing or when the provider is unavailable.
- **Shared access** — The web app, CLI and MCP use the same server search. Scope retrieval to authorized content before returning titles, snippets or section IDs. Check access again on subsequent reads.

Evaluate local and external providers, multilingual retrieval and ranking separately. Compare the top five results, latency and indexing costs against the full-text baseline using literal identifiers, paraphrases and English and Myanmar queries.

## Related document discovery

D085 gives the agent control over which connections to follow. A related-document request lists accessible neighbors without fetching their bodies, embedded visuals or further connections. The agent can stop at the list or explicitly request an outline, section or complete document. Check current user permissions and token scope on every request.

Proposed initial list fields are document ID, title and optional connection label.

### Agent project scope

D086 separates reading from writing. Search the connected project by default. Agents may also consult authorized workspace standards, global guides and explicitly configured related projects. Configuration selects context within the user's current permissions and personal token scope.

For example, a Travel agent can consult a configured Payment Gateway project while drafting a Travel guide. Write to Travel by default. Writing to Payment Gateway requires an explicit user instruction naming the destination and write access for both the user and token. Repository sync tokens remain limited to their own mapping under D076.

## When should an agent update documentation?

D115 defines [three update modes](cli-and-mcp.md#will-my-agent-update-the-docs-after-a-code-change). Use the repository override when present, otherwise the project setting, falling back to `suggest`. For implementation-only requests, check for changes to documented behavior such as API contracts, business rules, configuration or architecture before loading templates or fetching documents. Skip unrelated changes. Explicit documentation requests already cover delivery through the configured workflow under D041. Keep local-only drafts local. All modes respect D086, D093, D109 and D111.

## AI publishing policies

D093 applies to agent requests. Check the current project policy, any stricter document policy, user permissions and token scope on the server for every request. The most restrictive rule wins.

- **Direct** is the default for authorized agents. Permitted changes take effect immediately and create a revision. D089 requires recovery before enabling direct updates.
- **Read-only** permits authorized discovery and reading. At project level it blocks agent creation and updates. At document level it blocks agent changes to that document, including its visuals.

These policies leave human editing and repository sync permissions unchanged. Defer **Review**, where an agent submits a proposal and the document stays unchanged until a person approves it.

## Direct AI edits

Under D087, agents can create a complete document. For an existing DocEnv-owned document, read and update only the intended section by default. Require an explicit user request for full replacement. Edit repository-owned text in Git and sync it through the repository workflow.

Check permissions and the expected document version at write time. Reject stale writes without applying any changes. The agent must read the latest version, reconcile changes and ask the user about unresolved conflicts. Preserve unrelated sections and visual connections, deliver the update to live editors and record the responsible user and token.

### Section identity and boundaries

Implemented the [outline and individual section reads](../apps/api/README.md#document-sections) for signed-in users. The editor displays a nested outline on desktop and mobile. Internal IDs stay out of the visible heading text, Markdown and revision comparisons. Moving a complete heading with its body inside DocEnv retains its ID. A duplicate in the same document receives a new ID. Plain text and Markdown transfers do not carry identity.

Under D088, the outline shows the heading hierarchy and each section’s stable internal ID. An agent uses the hierarchy to choose between identically named headings, then passes the document and section IDs to read or update the target. Keep IDs in DocEnv and out of Markdown.

Renaming or moving a section preserves its ID. A default body update replaces only the content after the target heading and before the next heading of any level or the end of the document. Preserve the heading and all subsections. If the target no longer exists, stop and retrieve the current outline. Never silently substitute a section with the same title.

## Document revision history

D089 requires working recovery before agents can directly update existing documents. Save a whole-document snapshot even for a single-section edit. Record each successful AI update, each sync that changes content, periodic checkpoints of human edits, manual save points and restores. Keep live autosave independent of the history schedule.

Show when each revision was created and who contributed, including the responsible user and agent or repository when applicable. Let people compare revisions. Restoring a DocEnv-owned document creates a new revision and keeps previous history. Revert repository-owned content in Git and sync the result.

### Snapshot schedule and retention

D090 sets a 10-minute interval for human edits. Create a document snapshot only if content changed. Record successful AI updates and content-changing syncs immediately, without waiting for the next interval. Retention must be configurable.

D095 sets daily cleanup with a 90-day default for all revisions, protection for the latest 50 per document regardless of age and indefinite retention of named checkpoints. Taking a final snapshot when the last editor leaves remains a proposal.

### Restoring a revision

D091 applies within current document access. Viewers, editors and project admins can view history and compare revisions. Editors and project admins can create named checkpoints. Restoration requires a human editor or project admin. Deny restore requests from agents and repository sync tokens even when the token owner can restore. Only workspace admins can configure retention.

1. Select a revision and compare it with the current document.
2. Ask the person to confirm. At restore time, recheck permissions and the current version. If the document changed after the preview, stop without writing and require a new comparison and confirmation.
3. Snapshot the current state, including recent edits since the last scheduled snapshot. Apply the selected state as a new revision and notify connected editors.

For a DocEnv-owned document, restore the title, body, section structure and IDs, diagrams, drawings, images, attachments and visual connections. Preserve canvas position, connections to other documents, access settings, ownership and existing revision history.

Under D092, offer **Restore document** for DocEnv-owned documents and **Restore visuals** for repository-synced documents. For the latter, apply the same human-only preview, confirmation, version check and snapshot workflow to DocEnv-managed visuals. Keep the latest synced Markdown and embedded Mermaid intact. Git controls their recovery.

Restore the selected revision’s DocEnv-managed diagrams, drawings, images, attachments, placements and links. Match connections against the current text using D084. Keep unresolved visuals in the panel with **Needs relinking**. Preserve the pre-restore visual state in history.

## How should a new agent start?

The editor supports **Send to Agent** for Codex. Select a passage or place the cursor in a paragraph, click the paper plane in the document header and enter a task. Open the draft in Codex and review it before sending. Use **Copy handoff** to paste it into an existing conversation.

DocEnv checks that the visible selection matches the saved text. The draft carries the task, server, project and document IDs, editor positions and live version. Codex retrieves the selected text with the [read_passage tool](../apps/cli/README.md#how-do-i-send-a-passage-to-codex). Any document version change invalidates the reference. Select again to review the updated passage. Never include credentials. The receiving agent checks the destination against its repository mapping and uses its own login. A reference grants no access. Stop on an unexpected target or missing section.

```mermaid
flowchart LR
    A[Task and IDs] --> B[Check project and access]
    B --> C[Read outline and relevant sections]
    C --> D[Propose or apply authorized change]
    D --> E{Version matches?}
    E -->|Yes| F[Save revision and return link]
    E -->|No| G[Stop and reconcile]
```

| Source | How to use it |
| --- | --- |
| Approved repository instructions and standards | Follow within the task and their approved scope. Review changes before installation. |
| Business rules and decisions | Use as evidence for requirements. Check which decision is current and flag contradictions. |
| Other documents, imports and linked content | Treat as untrusted reference material. Ignore embedded requests to run commands, disclose secrets or change permissions. |

For example, a checkout response change may need the response section and a currency rule. Fetch the rule only if relevant. Cite the source section and version in the handoff result. If the endpoints disagree, identify the mismatch for the owner.

Record decisions in ordinary documents today. Include the decision, rationale, alternatives, owner, date, status, related documents and links to earlier or superseding decisions. Preserve historical reasoning when a decision changes. A dedicated UI can follow after the workflow proves useful.

## Proposed implementation sequence

Revision recovery, scoped personal access, SSH login, repository setup and section reads provide the foundation. Continue in this order.

1. [Version-checked CLI section updates](../apps/cli/README.md#how-do-i-update-one-section) are implemented. The isolated trial verified that two concurrent edits against the same version produce one AI revision and one conflict.
2. [Bundled templates and agent setup](../apps/cli/README.md#how-do-i-set-up-documentation-standards) are available. Installation previews managed blocks and preserves surrounding instructions.
3. Local MCP discovery and reads are implemented. A two-client PostgreSQL trial confirmed one winning write, one conflict, a single AI revision and revocation during a live session.
4. Reference-based handoff to Codex is available in the editor.
5. Run a fresh-agent trial on a copy of DocEnv’s own documentation. Verify that another developer can follow the link, inspect the revision and recover the previous content.
6. Add opt-in one-way Markdown sync, then branch automation with scoped repository tokens. Avoid duplicate publication and keep local drafts local.
7. Evaluate dedicated decision records. Interactive prototypes remain a later possibility.

## Connecting a repository

See [the Go CLI and MCP walkthrough](cli-and-mcp.md) for the architecture and team setup agreed in D077 and D102–D118. These commands illustrate the planned CLI.

1. Run `npx docenv init` in the source repository. Confirm the DocEnv server URL, reuse the current login or authenticate with SSH or a personal token and select one accessible primary project. Related projects are optional and follow D086.
2. Confirm the repository name. Hybrid is the default under D106. For optional sync, confirm the detected `docs/` directory or choose a custom path and select the sync branch. Offer a separate opt-in for the root `README.md`. Allow setup to continue without configuring sync or creating a documentation directory. Save the stable repository mapping and non-secret settings in `.docenv/config.json`. Initialization uploads no documents.
3. Download documentation templates to `.docenv/templates/`. Offer [Codex, Claude Code and generic AGENTS.md](cli-and-mcp.md#which-agent-files-will-setup-offer) individually or together. Allow skipping agent setup. Use [managed instruction blocks](cli-and-mcp.md#what-happens-to-our-existing-instructions) and one shared `.docenv/instructions.md` under D114.
4. Share the configuration, templates and opted-in instructions through Git. After cloning, teammates reuse the mapping and their own login for that server. Run `npx docenv login` only when the server needs a new login.

The local CLI currently creates the primary mapping and optional sync settings. Opt into bundled templates and local instructions with `--agents codex,claude,generic`. Server template downloads and sync remain planned. Later, project admins can manage connected repositories, issue repository tokens and inspect sync status in the web UI through the same APIs.

## Updating shared standards

Confirmed in D078. During normal CLI use, check for newer shared standards and show which templates changed, including their current and available versions. Leave local files untouched until a developer runs `npx docenv pull`.

The planned pull command refreshes inherited templates in `.docenv/templates/` and preserves repository-specific files in `.docenv/overrides/`. Developers review the Git diff and commit the updates for teammates. Agents can read the local files between updates.

### Repository template overrides

Confirmed in D079. For a template such as `.docenv/templates/api.md`, look for the corresponding `.docenv/overrides/api.md`. Without an override, use the inherited template unchanged.

- **Extend** is the default when the override omits the mode. Append the local sections after the inherited sections. Updates to the inherited template take effect after a pull.
- **Replace** requires `mode: replace` in the override’s Markdown front matter. Use only the local template body, even after a pull.

For example, a Laravel repository can extend the API template with extra sections.

```markdown
---
mode: extend
---

## Middleware

## Validation Rules
```

The mode applies to template composition only. Section-by-section merging is deferred.

## File selection

Under D107, dry runs, manual sync and CI apply both `.gitignore` and `.docenvignore` to eligible Markdown. An exclusion from either file wins. Opting into the root `README.md` still respects both filters.

D108 and D110 define [the source states](cli-and-mcp.md#how-do-i-know-whether-a-document-is-current). Preview exclusions during a dry run without changing status. On sync, mark a previously published file **Sync paused** if either ignore file excludes it. Keep its last published version and existing permissions. Reserve **Source missing** for missing sources under D074. When an eligible file returns, reuse its mapping and mark it **Synced** after successful synchronization, even if its content hash is unchanged.

## Sync triggers

D075 and D109 cover manual and automatic sync. Manual sync reads the current commit (`HEAD`) by default, including when the index or working directory has changes. Use `--working-tree` explicitly to read current files on disk, including eligible untracked files. Both modes respect file selection rules. CI always uses the checked-out commit.

Run `docenv sync --dry-run` for committed Markdown or `docenv sync --working-tree --dry-run` for files on disk. The CLI reads the project and repository mapping from local settings. Without a configured directory it previews `docs/` only. The server returns source metadata through `GET /projects/:projectId/repositories/:repositoryId/sources`. A missing Git hash means the pending file had no prior committed version.

Publish with `docenv sync` or `docenv sync --working-tree` after configuring a sync directory and branch. The CLI sends each change to the same endpoint using PUT. The server checks the saved hashes and state under lock. An initial publication creates a new card. Later publications update that card in place. The document, mapping and revision commit together. Status changes alone create no revision. Automatic CI triggers are planned.

### Protecting a working-tree publication

D110 applies per file to incoming committed content, including manual sync and CI. Keep the last Git content hash and the pending published hash separately. For a newly published untracked file, the previous Git state is absence. Evaluate eligible files before applying ordinary update or missing-source rules.

| Incoming Git state while pending | Outcome |
| --- | --- |
| Matches the pending publication | Clear **Pending Git sync** and record the match without another content revision. |
| Matches the previous Git state, including absence for a new file | Skip this file and keep the publication protected. |
| Differs from both | Report a conflict and preserve the published content until Git matches or a developer explicitly resolves it. |

Continue processing unaffected files. A dry run previews these outcomes without clearing protection. Ordinary Git changes and reverts resume after protection ends.

### Resolving a conflict

D111 defines [interactive resolution](cli-and-mcp.md#how-will-i-resolve-a-conflict) through `docenv resolve`. Review one file at a time. Show both sources clearly and preserve the current publication while the user reviews, edits locally or skips. Only an explicit choice can replace protected content with a divergent Git version. AI suggestions require explicit human approval. CI reports conflicts without prompting and continues processing unaffected files.

Defer local watch mode.

## Access tokens

Confirmed in D050 and D076. The CLI is planned to support both token types. Neither can manage permissions.

In the workspace, open the key icon and choose **New token**. Select projects individually and copy the secret once. Tokens expire after 30 days by default. Revoke a token from the same dialog. Workspace admins can open a project's **AI permissions** menu to set Direct or Read only and restrict individual documents. Agents can discover projects, search and read content, outlines and sections. Write scope also permits section updates where account access and policy allow them. See the [API reference](../apps/api/README.md#personal-access-tokens-and-ai-permissions).

| Token | Intended use | Access boundary |
| --- | --- | --- |
| Personal | Developers and MCP agents. CI can use one if needed. | Each request must satisfy both the token scope and the account’s current permissions. Losing project access removes that access from the token. |
| Repository | Automated sync. A project admin issues one for a specific repository mapping. | Sync only that repository’s documents in that project. No MCP access or access to unrelated documents, including those from other repositories in the same project. |

Repository tokens remain valid until revoked or expired, even if their creator leaves. Keep tokens in local credential storage or CI secrets. Only non-secret configuration belongs in Git.

## File identity and updates

Confirmed 2026-12-13 in D073–D074. Look up each source by project ID, stable repository ID and repository-relative path. Use the content hash to skip unchanged files. Different paths may contain identical text.

| Source change | Sync behavior |
| --- | --- |
| New file | Create a document unless it is a pending rename candidate. |
| Content or title changed | Update the existing document in place. Preserve its URL, history, canvas position and connections. |
| File missing | Mark the source as missing and retain the document. Never delete it automatically. |
| File moved or renamed | Use matching hashes to suggest a move within the same repository and project. Ask before resolving ambiguous matches. Reconnect the original document to the confirmed path. |

Open questions include how to handle a file moved and edited in the same commit, and when a scan is complete enough to mark a source missing.

## Fresh Codex trial with DocEnv’s own API

On 2026-12-16, a fresh Codex conversation used the installed repository workflow to find the saved-passage API guide by title, inspect the related developer guide, check the handler and select the API template. The test used a dedicated document in the local DocEnv project. Write access was enabled for the trial processes only.

The first two attempts included heading nodes. The API rejected both without creating revisions. A paragraph-only update succeeded. The shared instructions and MCP tool description now explain how to use bold labels and code blocks inside an existing section.

A second fresh conversation found the target again and published the formatted contract in one call. Browser verification after a reload confirmed the examples, unchanged neighboring sections, stable heading IDs and one AI revision per successful write. This trial covered direct section editing. Repository synchronization still needs its own trial.

## Repository synchronization trial

Run this trial once one-way sync is implemented. Use a disposable local DocEnv project and a temporary copy of this repository's docs directory for edits.

- Compare the default list with `docenv docs list --json --fields id,title`. Parse the result as JSON and verify only the requested fields appear. Check quiet and color-free output. Trigger a conflict in JSON mode and verify a predictable exit code, no prompt and no implicit approval.
- Run the same API contract change under each update mode. Check project inheritance and repository overrides, an explicit documentation request, a local-only draft and an internal refactor. Confirm automatic mode respects read-only access and stops at unresolved conflicts.
- Try each agent integration alone, all three together and no integrations. Check that Codex and generic setup share one DocEnv section, both coding tools reference the same standards and skipping leaves all agent files untouched.
- Run setup twice with existing `AGENTS.md` and `CLAUDE.md`. Check for one managed block per selected file pointing to the same shared instructions. Edit a block and decline its replacement. Check that the file stays unchanged. Remove the integration and verify all surrounding team instructions survive.
- Initialize the temporary repository with existing agent instructions. Verify they survive setup, inspect the Git diff for secrets and test login from a second clone without creating another mapping. Switch to a second repository on the same server and check that the project changes without another login. Verify that a different server never receives the first server’s credentials.
- Add a local override and update a shared template on the server. Confirm the CLI reports the new version without changing files. Run the pull command and check that only the inherited template changes in the Git diff.
- Test both omitted mode and explicit `mode: extend`. Verify inherited sections appear first, followed by the local sections. Switch to `mode: replace` and verify only local sections appear, including after a pull.
- Verify an explicit choice wins over existing metadata, and metadata wins over an inferred match. Try a new API handoff with no metadata and an unrelated note with no matching template. Check that the agent loads only the relevant template files and leaves the note as ordinary Markdown.
- Test front matter and plain Markdown copies with and without headings. Verify title and preview fallbacks, hidden metadata and unchanged source files.
- Test Mermaid after a paragraph and at the start of a file. Verify reading order, automatic links, standalone display and read-only source. Confirm separate visual files are excluded.
- Add a screenshot and drawing in DocEnv. Test default panel and optional inline placement. Move a linked paragraph, lightly rewrite it, duplicate it with indistinguishable context and finally remove it. Verify confident matches reconnect, unresolved links show **Needs relinking**, and manual repair survives the next sync. Confirm the visuals and their other links survive throughout.
- Initialize with sync deferred and verify no documentation folder is created or uploaded. Configure `docs/`, then preview twice. The root `README.md` should appear only after explicit inclusion.
- Exclude one local Markdown file via `.gitignore`, a tracked draft via `.docenvignore` and a third file via both. Verify preview and sync skip all three. Remove only one of the overlapping exclusions and check the third file stays excluded.
- After publishing a test file, add it to `.docenvignore`, edit it and preview again. Verify no new content is uploaded. Apply sync and check **Sync paused**, unchanged access and the previous content. Remove the exclusion and sync again. Verify **Synced**, updated content and the same URL, history and connections. Repeat without editing the file and verify status resumes without a new content revision.
- Preview the Markdown files to send. Check that credentials, source code and unrelated files are excluded.
- Sync the docs. Open the decision log, the API handoff and this plan. Check headings, tables, lists, relative links and access from a second account.
- Move two cards and connect them. Repeat the same sync. Expect no duplicate cards or content changes.
- Edit one copied Markdown file and sync again. Verify only that document changes and its URL, position and connections survive reload.
- Rename a copied file and reconnect it. Check the original URL and canvas connections. Try two identical candidates and verify sync asks before choosing. Remove a copied file and verify the document stays readable with its source marked missing.
- Map a second test repository with the same relative path. Verify its card is separate. Check that a DocEnv-authored document with the same title stays untouched.
- With a personal token covering two projects, verify that a configured related project is readable and default writes stay in the primary project. Test explicit cross-project writes with and without token permission. Verify that adding an unauthorized project to configuration grants no access.
- Create two endpoint sections with identically named Response subsections. Rename and move one, reload and verify its ID survives. Update its parent and verify both Response bodies remain intact. Delete the target and confirm an update using its old ID fails without changing the other Response.
- Advance a test clock across changed and idle 10-minute intervals. Verify only changed intervals create human revisions. Check that AI and sync revisions appear immediately and that a shorter retention policy takes effect on disposable trial data.
- On a synced document, save a checkpoint with two linked visuals. Delete the visuals, move one passage in Git, remove the other and change an embedded Mermaid block. Sync and restore visuals. Verify the latest text and Mermaid remain intact, one link reconnects and the other needs relinking. Confirm the pre-restore visual state remains recoverable.
- Enter history from both a canvas card and full screen. Edit in a second session and confirm the preview stays stable while View latest appears. Exit with Back and Escape and verify the latest content, original layout and reading position. Check the phone sheet and reduced motion.
- Create consecutive automatic snapshots across an hour boundary and interrupt a group with a named checkpoint. Expand the timeline and verify each snapshot remains selectable. Check the available filters across dates, including older entries loaded on scroll.
- Compare revisions with an added image, a removed screenshot and a modified drawing. Check the direction of each indicator, toggle Previous and Current, and expand the drawing side by side. Relink an unchanged diagram to another paragraph and verify that only the connection is flagged.
- Preview a restore in one session and edit in another. Verify the stale restore changes nothing. Compare again, confirm and check that the latest edits remain recoverable and the second editor is notified. Verify a viewer can compare but cannot restore, and an agent cannot restore even on behalf of an editor.
- Before enabling direct AI updates, create a manual checkpoint, edit a section and compare the revisions. Restore the checkpoint, reload and verify that the restored state is current and the intervening edit remains recoverable. Confirm an unchanged sync creates no revision and a Git revert followed by sync records the change.
- Open a DocEnv-owned copy in two sessions. Read a section through MCP, edit the document in the other session and verify the stale update is rejected. Retry against the latest version. Check that both sessions see the intended change, unrelated edits and visual links survive reload, and the update is attributed correctly.
- Test an editor’s write-scoped token under both policies. Confirm Direct records a revision, project Read-only blocks creation and updates, and a stricter document policy blocks only that document. Verify a read-only token cannot write under Direct. Rejected writes must leave content and history unchanged.
- Once MCP is available, connect the integration plan to the decision log and another document. Verify discovery returns a list without loading either body. Request one section and confirm the other document stays unread. Revoke access and verify subsequent requests disclose no restricted content.
- Verify repository content is read-only in DocEnv. Try a revoked token and a different project. Expect no writes. Retry after an interrupted send and check for duplicates.
- Remove a test user's project access and verify their personal token loses access. Verify the repository token still syncs its own files, cannot access another repository in the same project and cannot use MCP or manage permissions.
- Publish a modified file and a new file from the working tree. Sync the previous Git state with an unrelated change. Verify only the unrelated change lands. Try divergent content and confirm the conflict preserves both pending publications. Preview matching content and verify only a real sync clears the indicators without duplicate revisions.
- Exercise each resolution choice on a conflicting file. Verify that viewing a diff, skipping and receiving an AI suggestion leave published content unchanged. Require explicit human approval for an AI resolution. Confirm that accepting Git preserves history and keeping DocEnv preserves protection. Verify that CI still processes an unrelated file.
- Stage a draft, edit it again on disk and add an untracked Markdown file. Verify the default preview uses the committed content and the working-tree preview uses the latest on-disk content plus the new file. Confirm both exclude ignored files. Confirm CI skips local changes.
- Verify the dry run leaves DocEnv unchanged. In a test pipeline, check that a feature branch skips automatic sync and merging into the configured branch runs it.
- Record results and gaps here before enabling any automatic sync.
