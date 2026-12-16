# How will the DocEnv CLI and MCP server work?

**We chose Go for both.** The plan is to ship one executable called `docenv`. You can run a command in a terminal, or your AI application can start the same executable in Model Context Protocol (MCP) server mode.

[Decisions D077 and D102–D118](decisions.md) cover shared setup, SSH, the Go architecture and project mapping. The [Go CLI](../apps/cli/README.md) supports help, version and [offline repository status](../apps/cli/README.md#how-does-the-cli-know-which-project-i-am-in), plus [interactive initialization](../apps/cli/README.md#how-do-i-connect-my-repository) and [SSH and personal token login, whoami and logout](../apps/cli/README.md#how-do-i-sign-in). The CLI can also [list, search and read documents, outlines and sections](../apps/cli/README.md#how-do-i-find-one-passage). The CLI supports [version-checked section updates](../apps/cli/README.md#how-do-i-update-one-section). The [local MCP server](../apps/cli/README.md#how-do-i-connect-an-mcp-client) uses the Go MCP SDK and standard input and output. It exposes eight read tools by default. Enabling writes adds primary-project section updates.

## Why choose Go?

Imagine you ask your coding agent to update the checkout API documentation. It might check the project, search for the API, read the outline, fetch one section and submit an edit. If each step launches a command, you pay the startup cost five times.

We want those commands to start quickly, use little memory and run on a developer’s machine without requiring a language runtime installation. Go lets us ship a native executable. It also gives contributors a small, self-contained place to learn Go, starting with a command and following it through to an HTTP request.

When an AI application keeps the MCP server running, startup happens once. Then the number of API calls and how much text we send to the agent matter more. For a checkout update, fetch the outline and the relevant section. Let the agent decide whether it needs another document.

## How will we build the first command?

Under D118, Cobra handles the command tree, flags and help. Start with the Go standard library for HTTP, JSON and local files. Add another dependency only when a specific requirement justifies its cost.

The first working milestone includes a local `docenv version` command and `docenv --help`. Run them from an empty directory without a repository, credentials or a network connection. Test the readable version and `docenv version --json` against the same version value. Capture startup time and binary size before adding terminal effects.

Keep command logic separate from presentation. For example, a future progress display can report progress as files finish. The terminal can draw that progress while the JSON formatter returns a single structured result. MCP can reuse the same operation without running Cobra.

### What could the terminal look like later?

Use a short animated spinner while waiting for the server, a progress bar when the file count is known and a steady summary once the task finishes. Here is a proposed final frame.

```text
  DocEnv  /  Booking API
  ████████████████████  12/12

  ✓  2 updated    9 unchanged
  !  1 conflict   docs/booking.md

  Run docenv resolve to review the conflict.
```

Keep fast commands instant. Avoid artificial delays, leave a plain-text fallback for logs and pipes, and keep animation out of JSON, quiet mode and MCP traffic. A terminal styling library can wait until we prototype the interactive experience.

## Where does the code run?

```mermaid
flowchart TD
    Dev[Developer] --> CLI
    Agent[AI application] --> MCP
    Agent --> CLI
    subgraph GoApp[DocEnv executable in Go]
        CLI[Terminal commands] --> Client[Shared HTTP client]
        MCP[MCP server] --> Client
        Config[Repository settings] --> Client
        Auth[Local authentication] --> Client
    end
    Client --> API[DocEnv API in TypeScript and Fastify]
    Web[React editor] --> API
    API --> Checks[Permissions and version checks]
    Checks --> Save[Yjs edits and revision history]
    Save --> DB[(PostgreSQL)]
```

The two entry points share the same client. A command can print a readable result or JSON. An MCP tool can return structured data directly. Neither needs to launch the other for each request.

The existing backend remains responsible for authorization, collaboration, conflicts and revisions. For example, both entry points use the same [section update API](ai-section-updates.md). A stale edit must stop in either mode.

## What happens when I connect a repository?

Suppose your team keeps a Laravel monolith in one repository called `booking`. Run `docenv init` once, confirm the server, sign in and choose Booking as the primary project. You can skip related projects entirely. The CLI shows the files it proposes to create or update. Existing instructions in `AGENTS.md` stay intact.

| Shared through Git | Personal to each developer |
| --- | --- |
| Server URL, project ID and stable repository mapping in `.docenv/config.json` | Account and trusted server selection |
| Inherited templates and repository overrides | Personal token or access to a local SSH key |
| Optional agent instructions and skills | Local credential storage and session state |

## Which agent files will setup offer?

Under D113, teams can [install multiple integrations](../apps/cli/README.md#how-do-i-set-up-documentation-standards) or skip agent setup. Suppose one developer uses Codex and another uses Claude Code. Both should find the same Booking API template and the same publishing rules.

| Choice | Repository files |
| --- | --- |
| Codex | [AGENTS.md](https://developers.openai.com/codex/guides/agents-md/) and [`.agents/skills/docenv/SKILL.md`](https://developers.openai.com/codex/skills/) |
| Claude Code | [CLAUDE.md](https://code.claude.com/docs/en/memory) and [`.claude/skills/docenv/SKILL.md`](https://code.claude.com/docs/en/skills) |
| Generic AGENTS.md | A short section in `AGENTS.md` that works without a skill loader |

Selecting both Codex and generic instructions should produce a single DocEnv section in `AGENTS.md`. Both skills and the selected instruction files point to `.docenv/instructions.md` for the common workflow. Templates remain in `.docenv/templates/` and repository overrides still apply. Keep credentials outside all generated files.

### What happens to our existing instructions?

Suppose your team already has Laravel conventions in `AGENTS.md`. Setup preserves those conventions and appends one short block like this.

```markdown
<!-- docenv:start -->
## DocEnv

For documentation tasks, read .docenv/instructions.md and follow the relevant project template.
<!-- docenv:end -->
```

The same rule applies to `CLAUDE.md` when Claude Code is selected. Setup creates a missing file and reuses an existing block on later runs. Preview updates before applying them. If a teammate edited the block, ask before replacing it. In non-interactive mode, report the conflict and leave the edits intact. Planned removal will target only DocEnv-managed content. A developer’s surrounding instructions stay in place.

Use `docenv agents install codex claude` to install or refresh the bundled files. Dedicated update and removal commands remain planned.

## How does an agent know what to read first?

A Booking admin can designate the project overview, architecture principles and developer guidelines as essential context. Under D116, agents start with a short list containing each accessible document’s title, description, ID and version. Marking a document essential grants no additional access.

For a cancellation endpoint, the agent can check the guidelines, search for cancellation rules, inspect the matching outline and fetch only the relevant sections. It can skip unrelated documents. The list helps orient the agent without loading every essential document into every conversation.

## Do I need an AI model to search?

No. The CLI currently uses the web app’s literal search. The planned default uses PostgreSQL full-text search. A developer searching for `BookingController` or `POST /bookings` should also be able to find those exact strings.

If a teammate asks “How do I cancel a booking?” and the guide says “terminate a reservation”, optional semantic search can help connect the two phrases. An administrator can enable hybrid search with pgvector and a configured embedding provider. Both modes follow the same access rules. See the [search plan](ai-and-repository-sync.md#search-architecture) for implementation status.

## Will my agent update the docs after a code change?

Suppose you ask your agent to implement booking cancellation. You haven’t asked for documentation yet. The agent’s next step depends on the project setting or the repository override.

| Mode | After the endpoint is implemented |
| --- | --- |
| `manual` | Wait for a documentation request. |
| `suggest` (default) | Identify affected documents and ask before editing them. |
| `automatic` | Update affected documentation through its configured workflow and report the result. |

With `suggest`, you might see this question.

> The new cancellation endpoint changes the API reference and booking status guide. Should I update both?

If you already asked to implement **and document** the endpoint, the agent can proceed without asking again. A local-only draft stays local. A refactor that preserves documented behavior needs no documentation prompt.

Here is a proposed override in `.docenv/config.json`. Omit it to inherit the project setting.

```json
{
  "documentation": {
    "updateMode": "suggest"
  }
}
```

The mode controls when the agent acts. It cannot grant write access, approve conflict resolution or bypass revision history. Repository Markdown still follows the configured Git sync workflow.

## Will initialization upload my documentation?

**No.** Hybrid is the default. You can work directly in DocEnv from day one and configure one-way Markdown sync later. Each document has one source of truth. Edit a synced API reference in Git and a DocEnv-owned onboarding guide in DocEnv.

The current CLI suggests an existing `docs/` directory. A future interactive menu could look like this.

```text
Documentation mode      Hybrid
Sync directory          Use docs/ · Choose another folder · Configure later
Include root README.md? No
```

Choosing a folder leaves the root `README.md` excluded unless you opt in separately. If you defer sync, setup leaves the documentation directories alone. After configuring sync, use `docenv sync --dry-run` to preview which documents would change.

## Can we keep drafts in Git without publishing them?

Yes. Suppose your team wants to review a draft in a pull request before sharing it in DocEnv. Add this rule to `.docenvignore` at the repository root.

```text
docs/drafts/
```

The [sync preview](../apps/cli/README.md#how-do-i-preview-repository-sync) skips files excluded by either `.gitignore` or `.docenvignore`. Move a finished draft to `docs/api/`, commit the move and run `docenv sync --dry-run` to check that it is eligible. If you exclude an already published file, its last published version stays visible to the same readers. Manage access separately in DocEnv.

## Can I share an API change before committing it?

Yes. Suppose you edited `docs/booking.md` and created `docs/cancellation.md`. Your frontend teammate needs both changes today. Preview first, then [publish](../apps/cli/README.md#how-do-i-publish-markdown) from the same source.

| Source | Preview only | Publish command |
| --- | --- | --- |
| Current commit (`HEAD`) | `docenv sync --dry-run` | `docenv sync` |
| Files on disk | `docenv sync --working-tree --dry-run` | `docenv sync --working-tree` |

The default uses the committed version of Booking and skips the new Cancellation file, even if you have staged both. For the early handoff, preview the working tree first. Check every proposed change because the flag covers **all eligible files** in the configured paths. Both ignore files still apply. Publishing leaves Git unchanged.

CI always uses the commit checked out for the job. A working-tree publication can differ from that commit until the changes land in Git.

## What if CI runs before I commit?

Suppose you publish a new Booking response from your working tree. A teammate then pushes a change to Payments. The pipeline still sees the previous Booking response in Git.

DocEnv keeps your new Booking response visible with **Pending Git sync** and publishes the Payments change normally. When Git delivers the same Booking text you already published, the indicator clears without another content revision.

If someone commits a different Booking response, sync reports a conflict for that file. Readers keep seeing your published version until the content matches or a developer explicitly resolves the conflict.

## How will I resolve a conflict?

Run `docenv resolve` and select the file. The planned CLI shows a Git-style diff. In this example, the minus line is what readers see in DocEnv and the plus line is what Git would publish.

```diff
--- DocEnv/docs/booking.md
+++ Git/docs/booking.md
@@ -1 +1 @@
-Returns HTTP 201 with the booking ID.
+Returns HTTP 201 with the booking ID and confirmation code.
```

| Choice | Result |
| --- | --- |
| Use Git version | Publish the reviewed Git content and preserve the earlier DocEnv revision. |
| Keep DocEnv version | Keep the published version protected until Git matches. This leaves the local file unchanged. |
| Resolve manually | Edit the Markdown locally, review the result and commit it through the usual Git workflow. If it differs from both versions, review and accept the new Git version in DocEnv. |
| Skip for now | Leave the conflict open and move to the next file. |

An AI agent may explain the difference and propose a resolution. A human must explicitly approve the proposed change before the agent applies it. CI reports the conflict and continues with other files.

## How do I know whether a document is current?

Look for the small source indicator on a repository document.

| Status | What it tells you |
| --- | --- |
| Synced | The published content matched the source at the last successful sync. |
| Pending Git sync | A working-tree publication is protected while Git catches up. |
| Sync paused | An ignore rule excluded the source. The last published version remains available. |
| Source missing | The source file could no longer be found. The document stays available. |

For example, commit an ignore rule for `docs/api/booking.md` while drafting a change. A dry run previews the pause without changing DocEnv. After sync, readers see **Sync paused** and the previous version. Once both ignore files allow the path again, the next successful sync updates the same card, preserving its URL, history and connections.

## What if we split the application later?

Start with one repository and one project. Here’s a version 1 `.docenv/config.json` for the monolith, using placeholder IDs.

```json
{
  "version": 1,
  "server": "https://docs.company.com",
  "projectId": "booking-project-id",
  "repositoryId": "booking-repo-id"
}
```

If the web app moves into its own repository, it can still share the Booking project. Give the new repository its own repository ID so two files called `docs/setup.md` remain distinct.

If Payments has its own DocEnv project, you can add `"relatedProjects": ["payments-project-id"]` to the Booking configuration. An agent investigating checkout can then consult authorized Payments documentation when needed. Booking remains the default search and write destination. Writing to Payments requires explicit user direction, valid permissions and a policy that allows the edit. Listing a project grants no access.

The initial CLI uses one primary project across the entire repository, including a monorepo. Directory-specific mappings are deferred.

## Do I have to log in every time I switch repositories?

**Once per DocEnv server while your credentials remain valid.** Each teammate uses their own account. The CLI reads the server and primary project from the current repository’s `.docenv/config.json`. Switching folders changes the project automatically.

Imagine you signed in to `docs.company.com` while working on checkout. Your credential covers Booking and Payments.

| Repository | Server | Primary project | What happens? |
| --- | --- | --- | --- |
| `booking-api` | `docs.company.com` | Booking | You can edit eligible sections. |
| `booking-web` | `docs.company.com` | Booking | Same login and project, separate repository ID. |
| `payment-service` | `docs.company.com` | Payments | Same login. Your View access allows reading only. |
| `client-portal` | `docs.client.example` | Portal | Sign in separately for this server. |

After cloning, run `docenv login` if you have no valid credentials for that server. A valid token missing the selected project calls for a scope check. Signing in again with that same token cannot expand its access. A teammate who clones your repo gets the mapping and uses their own permissions.

Interactive login displays the destination before token entry. Piped login requires an explicit server. Credentials stay scoped to the selected server. Initialization previews the server and project before saving the mapping.

### What if I run init again?

The current CLI displays the existing mapping and leaves the file unchanged. It rejects conflicting server or project flags. A routine login should leave the Git working tree unchanged. Use `docenv pull` to review [shared template updates](ai-and-repository-sync.md#updating-shared-standards).

## How will an agent read the output?

A developer running `docenv docs list` gets a readable list. An agent looking for the checkout documentation can request just the fields it needs.

```sh
docenv docs list --json --fields id,title
```

```json
[
  {"id": "153a66e6-9c59-47ad-8643-c920417e2c2b", "title": "Checkout API"},
  {"id": "ba44d543-6be8-47fb-9628-bf82798b659b", "title": "Refunds"}
]
```

The agent can then request the Checkout outline without spending context on the Refunds document. These commands work in a configured repository.

| Option | Behavior |
| --- | --- |
| Default | Show a readable summary, progress and actionable errors. |
| `--json` | Return structured output without prompts, color or progress indicators. |
| `--fields id,title` | Select the fields to return in JSON results. |
| `--quiet` | Suppress routine output while preserving the exit status. |
| `--no-color` | Keep the readable output and disable color. |

Commands use consistent exit codes so automation can detect failures and conflicts. If a decision requires human approval, JSON mode reports the unresolved action and stops short of applying it. Section updates return 0 for confirmed success, 2 for a version conflict and 1 for other errors. Diagnostics go to stderr.

## How will I install it?

Build the same Go code for each supported operating system and processor. Start with a direct executable for local testing. Plan for npm and Homebrew distribution so teams can choose a familiar installation method. The package names and release order are proposals.

| Proposed command | Purpose |
| --- | --- |
| `npx docenv init` | Try setup through npm on a machine with Node.js |
| `docenv status` | Inspect the local project mapping. Access checks are planned. |
| `docenv docs outline <document-id> --json` | Give an agent the heading tree |
| `docenv mcp` | Start the MCP server when an AI application needs it |

## How will we know it feels lightweight?

Measure the first local build before adding features. Record the OS, processor, CLI version and sample repository. Time a directly installed executable separately from a first-time npm download or a network request.

| Proposed benchmark | Initial goal |
| --- | --- |
| Median startup for a local command over 30 launches | Under 50 ms |
| Peak resident memory for a typical local command | Under 30 MB |
| Compressed download per platform | Under 15 MB |
| Background processes left by a completed CLI command | None |
| Unchanged files uploaded during sync | None |

Compare these targets with the [first local measurements](../apps/cli/README.md#how-fast-is-this-build). Keep routine commands free of full repository scans. Measure API latency and response size separately once we have a working client.
