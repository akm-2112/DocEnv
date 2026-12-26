# Your first DocEnv CLI command

Try help, version and local repository status without an account or running server. SSH login, personal token login and interactive repository initialization are available with a running DocEnv server. Version-checked section updates are available. The same binary runs a [local MCP server](#how-do-i-connect-an-mcp-client). [Preview](#how-do-i-preview-repository-sync) and [publish](#how-do-i-publish-markdown) repository Markdown.

## How do I run it?

From the repository root, use Go 1.25 or newer. The first build may download the Go MCP SDK, Cobra, go-keyring, x/term and their dependencies.

```sh
cd apps/cli
go build -trimpath -o bin/docenv ./cmd/docenv
./bin/docenv --help
./bin/docenv version
./bin/docenv version --json
./bin/docenv status
./bin/docenv status --json
```

Running the binary without arguments also prints help. Both `--version` and `-v` print the same readable version as `version`. The JSON flag belongs to the `version` command.

```text
$ ./bin/docenv version
docenv dev
$ ./bin/docenv version --json
{"version":"dev"}
```

The local build uses `dev` until a release build supplies a version. The executable stays in the ignored `bin/` directory. Nothing is installed globally.

## How do I connect my repository?

Run the built executable from anywhere inside the Git worktree you want to connect. From `apps/cli` in DocEnv itself, try this preview on an unconfigured checkout.

```sh
./bin/docenv init --server http://127.0.0.1:5173 --dry-run
```

Omit `--server` to enter the web URL interactively. Setup reuses your saved login. If you have no login for that server, a terminal prompts for a personal token with typing hidden. If a saved token has expired or been revoked, run `login --server <url>` to replace it.

1. Pick a numbered project. Each row shows the project name, token access and ID. Two projects can have the same name.
2. Choose the sync folder. If the repository has a `docs` folder, Enter selects it and `skip` defers sync. Otherwise Enter defers it, and running `init` again asks once more. If you choose a folder, confirm the branch (default `main`) and whether to include the root README (default No). The preview uses these settings. Setup never uploads documents.
3. Review the exact JSON for `.docenv/config.json`. A dry run ends here. To save, run `./bin/docenv init` and type `y` at the final prompt. Pressing Enter cancels. If you supplied a new login, confirmation also saves it to the OS credential store.
4. Run `./bin/docenv status` for local settings and `./bin/docenv whoami` for the current server identity. Neither command needs a URL once the mapping exists.

A new preview proposes a fresh repository ID. It becomes stable when saved. For a shared deployment, review and commit the mapping so teammates reuse that ID. Keep a localhost trial configuration local. Initialization never stages files. Agent setup is opt-in.

### What if my teammate already ran setup?

When a mapping already exists, `init` displays local status without making a network request. It refuses a different server or project. Run `login` separately if you need your own credentials.

### Can an agent preview the mapping?

Use a saved login and supply the server and exact project ID.

```sh
./bin/docenv init --server https://docs.example.com --project booking-project-id --json
```

Replace the example ID with one available to your token. JSON mode never prompts or saves. A new mapping has `configured: false`, a proposed `preview` and a selected `project`. An existing mapping has `configured: true` and a `config` object.

### Where should I start reading the Go code?

Follow [the setup command](internal/command/init.go) from Git root discovery to [project listing](internal/auth/projects.go). Initialization only reads the authenticated account and project list from the server. [Config creation](internal/config/create.go) generates a random repository ID and uses the same JSON formatting for preview and save. A temporary file and a hard link prevent replacing a configuration another process created during review. The filesystem must support hard links.

## How do I connect an MCP client?

Build the executable, sign in with your own account and initialize the repository once. Run `docenv whoami` and `docenv status` from that checkout to verify the account and destination. Use a scoped read-only credential for a first trial.

In a client that supports local stdio servers, set the executable and arguments as shown here. Replace both absolute paths with your own. The outer configuration format depends on the client.

```json
{
  "mcpServers": {
    "docenv": {
      "command": "/absolute/path/to/docenv",
      "args": ["mcp", "--repo", "/absolute/path/to/checkout"]
    }
  }
}
```

The client starts the process and communicates over standard input and output. Running it manually will wait for protocol messages. No listening port or login prompt is involved. The process uses the CLI's OS credential store. Never put a token in the client configuration. Restart the process after changing the repository mapping. It checks the current login on every tool call.

**What should I ask first?**

> Find the checkout API documentation in the primary project. Show the success response and cite its document ID, section ID and live version. Leave the document unchanged.

| Tool | What it returns |
| --- | --- |
| `list_projects` | Accessible projects in this mapping and the configured primary ID |
| `list_documents` | Document IDs, titles and AI access |
| `search_documents` | Title and body matches for a literal query |
| `related_documents` | Direct canvas neighbors and labels, without their content |
| `read_outline` | Heading tree with stable IDs |
| `read_passage` | The exact text from a versioned Send to Agent reference |
| `read_section` | One section body and the document's live version |
| `read_document` | Full editor JSON and content version |

Pass an optional `projectId` to read a configured related project. The API still checks project membership and credential scope. Access labels describe permissions. A server started without write tools cannot edit even when the credential permits writes.

**How do I enable updates?** Append `--allow-writes` to the arguments and restart the client. This exposes `update_section` for the primary project only. Use it only for an authorized task. Supply `documentId`, `sectionId`, the exact `expectedLiveVersion` from the reviewed section and the complete nonempty `body` array. Missing blocks are removed. The server rejects an empty array. Use the CLI for an intentional clear. A conflict returns a tool error. Read the latest section and reconcile before submitting again. A successful change returns its revision ID.

## How do I send a passage to Codex?

1. Connect the local MCP server above. Restart previously running clients after rebuilding the binary so they discover `read_passage`.
2. Select text in a saved document or put your cursor in a paragraph. Click the paper plane **Send to Agent** in the document header.
3. Check the passage and enter a task such as “Compare these response fields with the checkout handler and report mismatches.”
4. If Codex uses a project-specific configuration, expand **Local repository** and enter the absolute path to that checkout. The browser remembers this preference for the project. Check the folder and branch before running the task.
5. Choose **Open in Codex** and review the [desktop chat draft](https://learn.chatgpt.com/docs/app/commands). Send it from Codex. If the desktop app does not open, use **Copy handoff** in a matching project chat.

The desktop link contains your task, a reference and any specified folder path. Keep sensitive information out of the task. The passage stays in DocEnv until the client reads it with its own credentials. A reference grants no permissions. A stale reference requires a new selection. The default read-only connection works for this flow.

## How do I set up documentation standards?

On a configured checkout, try the preview from `apps/cli`. This works offline.

```sh
./bin/docenv agents install codex claude --dry-run
./bin/docenv agents install codex claude
```

Review the proposed contents and type `y` to apply. Press Enter to cancel. For a new repository, combine the same choices with setup through `docenv init --agents codex,claude`. Without the flag, `init` asks which files to add and recommends a choice from the `AGENTS.md` or `CLAUDE.md` it finds. It skips the question for `--json` and piped input, so scripts add files only with `--agents`. New files are listed by name. Use `--dry-run` to read their full text. Both commands support `--json` for a preview without prompts or writes.

| Choice | Files installed alongside the [writing standard](internal/agents/assets/standard.md) and templates |
| --- | --- |
| `templates` | The standard and templates only |
| `generic` | Shared instructions and a marked block in `AGENTS.md` |
| `codex` | Generic files plus `.agents/skills/docenv/SKILL.md` |
| `claude` | Shared instructions, a marked block in `CLAUDE.md` and `.claude/skills/docenv/SKILL.md` |

The [shared workflow](internal/agents/assets/instructions.md) lives at `.docenv/instructions.md`. Both skills use it. Selecting Codex and generic together creates one block. The [template index](internal/agents/assets/templates/index.md) points to overview, guide, API, decision and meeting templates. These are bundled in the executable. For team-specific additions, create a matching file such as `.docenv/overrides/api.md` or `.docenv/overrides/standard.md`. The workflow tells agents to append it, or use it alone if its front matter sets `mode: replace`. The CLI leaves overrides untouched.

**What if my team already has instructions?** Setup appends a marked block and preserves surrounding text. Rerun install to check for changes. A differing managed block or standalone file appears as a conflict. Replacing it requires separate confirmation. Declining cancels the whole plan. Malformed markers and symbolic links stop setup. File writes are individually atomic. If interrupted, check Git status and rerun the preview. Omitting a previously selected integration leaves its files in place.

## How do I sign in?

Choose the gear button at the top right, then **Developer** and **New token**, select the projects you need and copy the token once. Start with read access if you only want to try signing in.

Run these commands from `apps/cli`. Use the web address you open in your browser. For local development the web app forwards `/api/whoami` to the backend.

```sh
./bin/docenv login --server http://127.0.0.1:5173
./bin/docenv whoami --server http://127.0.0.1:5173 --json
```

Check the displayed destination before pasting your personal token into the hidden prompt. For a deployed server use HTTPS. Plain HTTP is allowed only for localhost and loopback addresses. The CLI refuses redirects.

### Can I use an SSH key instead?

Yes. DocEnv uses [OpenSSH signing](https://man.openbsd.org/ssh-keygen.1) over the web API. No shell account or SSH port is needed. Use an Ed25519 key with a matching `.pub` file. A dedicated key makes it easier to revoke DocEnv access independently.

1. Choose the gear button at the top right, then **Developer** and **Add SSH key**.
2. Paste the contents of the public `.pub` file. Keep the private file on your machine. Choose an expiry and grant read access to one project for a first trial.
3. Choose **Register key**, then sign in using the web address configured as the server’s `APP_ORIGIN`.

```sh
./bin/docenv login --ssh --server http://127.0.0.1:5173
./bin/docenv whoami --server http://127.0.0.1:5173
```

The default key is `~/.ssh/id_ed25519`. Add `-i ~/.ssh/docenv` for another key or `-i ~/.ssh/docenv.pub` to use a key loaded in ssh-agent. For an encrypted key, load it in the agent before using `--json`. In a configured repository you can omit `--server`. For a new repository, sign in first and run `init` with the same server.

```mermaid
sequenceDiagram
    participant CLI
    participant OpenSSH
    participant API as DocEnv API
    CLI->>API: Public key
    API-->>CLI: Single-use challenge (90 seconds)
    CLI->>OpenSSH: Sign server address and challenge
    OpenSSH-->>CLI: Signature
    CLI->>API: Challenge and signature
    API-->>CLI: Scoped session
    CLI->>API: Verify identity before saving
```

A successful login replaces the saved credential for this server across repositories. The SSH session lasts one hour at most and ends sooner if the key expires or is revoked. Run `login --ssh` again to renew. The key’s project scopes, your current permissions and AI policies all apply.

### Where does the token go?

```mermaid
flowchart TD
    Prompt[Hidden prompt or pipe] --> Login[docenv login]
    Login --> Check[Verify with the selected DocEnv server]
    Check -->|Accepted| Store[Save in OS credential store]
    Check -->|Rejected| Keep[Leave previous login unchanged]
    Store --> Who[docenv whoami]
    Who --> Verify[Recheck identity and expiration online]
    Logout[docenv logout] --> Remove[Remove local entry for this server]
```

Follow [the command](internal/command/auth.go) to see how it selects a server. An explicit `--server` takes priority. Inside a configured repository, omit the flag to use the server from `.docenv/config.json`. A new login for the same server replaces the previous token only after verification.

The [identity client](internal/auth/server.go) sends the token as a bearer credential and checks the response. The [credential store](internal/auth/credentials.go) uses a separate entry for each normalized web address, including its port and deployment path. On macOS, look for **DocEnv CLI** in Keychain. If the operating system store is unavailable, the CLI reports an error and leaves credentials out of the repository.

Two repositories on the same server share the saved login. `whoami` returns the account ID, name, server and token expiration in JSON mode. It checks your login each time. A successful identity check alone cannot establish project permissions.

### Can a script sign in?

Use `login --server https://docs.example.com --token-stdin --json` with a token piped from your secret manager. The explicit destination prevents a repository from choosing where a script sends the token. This still saves the verified login in the OS credential store. Avoid putting the token in command arguments, shell history or tracked files.

### How do I sign out?

```sh
./bin/docenv logout --server http://127.0.0.1:5173
```

Logout works offline and removes the local entry for this server across repositories. To invalidate a token or all sessions for a key, revoke it from the **Developer** page. Once revoked, `whoami` rejects it. Generate a replacement and run `login` again if needed.

## How do I preview repository sync?

Sign in with project read access and run these commands from `apps/cli` in the initialized repository. The server needs migration 020.

```sh
./bin/docenv sync --dry-run
./bin/docenv sync --working-tree --dry-run --json
```

The first command pins the current commit, even if you staged a change. The second hashes files on disk, including untracked files. Both read the local project settings. If you deferred sync, the preview assumes `docs/` without saving that choice. Use `sync.includeReadme` to opt into the root README.

The CLI selects regular `.md` files and applies root and nested `.gitignore` rules plus the root `.docenvignore` from the selected snapshot. It requests only source metadata from DocEnv and compares SHA-256 hashes of the original bytes locally. No Markdown is sent. A [local check](internal/docsync/check.go) marks files the server would probably reject, such as those with checkbox lists, HTML or images. In JSON the reason is in `problem`. The server makes the final decision. The preview does not check permission to publish.

| Result | Meaning |
| --- | --- |
| create, update, unchanged | The path is new, changed or identical for this repository and project. Titles never determine identity. |
| excluded, pause | Ignore a new file or keep a mapped document visible while its source is outside selection. |
| missing, resume | A mapped source disappeared or an unchanged source returned. Matching new files are possible moves only. |
| confirm, protected, conflict | Git matches a pending publication, still has the previous version, or has diverged. |

These are predictions. The command never clears pending status, relinks files or deletes documents. The preview can run with read-only access.

## How do I publish Markdown?

Set `sync.directory` and `sync.branch` in the local project configuration. Any active token or SSH key granted access to this project can preview, including Git only. Check `canPublish` in JSON output. Publishing requires current Edit access and **Publish from Git** on the credential for this project. This covers every repository in the project regardless of AI settings or document overrides. The CLI stops before uploading Markdown if permission is absent. Upgrade the API and CLI together. Review the files in your preview before sharing them with everyone who can read the project.

```sh
./bin/docenv sync --dry-run
./bin/docenv sync
```

Manual sync reads the checked-out commit on any branch. Use `--working-tree` on **both commands** to share local edits including untracked Markdown. Those edits stay protected until Git catches up. A conflict leaves the publication intact and returns an error. Use `--json` for paths, document IDs and new revision IDs.

Each changed file gets its own transaction. If the server refuses a file, sync marks it `failed`, continues with the rest and exits with code 1. A lost connection or an invalid login stops the sync, and the remaining files are marked `not sent`. Fix the problem and rerun. An unchanged file needs no upload or revision. Removing or excluding a file keeps its last version available. Review possible moves before publishing because new paths create new documents.

The first level-one heading supplies the title, with the filename as fallback. The importer supports headings, lists, links, tables and fenced code. Embedded HTML, images and task lists are rejected. Links styled as inline code keep the link. Edit the original file and sync again to update the title, text or Mermaid diagrams.

In DocEnv, project editors can add Excalidraw drawings and upload images from the **Diagrams** panel. These stay in DocEnv across Git syncs. Small wording changes can reconnect automatically. If the panel shows **Needs relinking**, expand the review to inspect suggested passages or select replacement text yourself.

Put a top-level `mermaid` fence immediately after a paragraph to link the diagram to that passage. DocEnv lists diagrams in source order in the Diagrams panel. A fence after a heading, list or another diagram stands alone. Nested fences stay in the text. Sync rebuilds the diagrams and links from Markdown, so edit or remove the fence in Git to change the diagram.

The first sync after upgrading may report an update for an unchanged file that still displays Mermaid as code. This creates one sync revision. Empty diagrams, diagrams over 16,000 characters and more than 50 diagrams per file cause that file to be rejected without replacing its last successful sync.

## How do I find one passage?

From a configured repository, start with the title or a phrase you remember. These examples assume you built the binary in `apps/cli` and are running it from that directory.

```sh
./bin/docenv docs list
./bin/docenv docs list --json --fields id,title
./bin/docenv docs search "checkout API"
```

The list shows document IDs, effective AI access and titles in the primary project. JSON fields are `id`, `title` and `aiAccess`. Search uses the same case-insensitive substring matching as the web app. It returns up to 50 matches. If `hasMore` is true in the JSON response, narrow the query.

**Do I have to fetch the whole document?** No. Copy a document ID from the results and read its outline. Pick a heading and use its stable ID.

```sh
./bin/docenv docs outline <document-id>
./bin/docenv docs read <document-id> --section <section-id> --json
```

Replace the angle-bracket placeholders with actual IDs. The outline and section each require one request. Compare their `liveVersion` values. If they differ, refresh the outline. A section ends at the next heading, even if that heading is a child. Use `docs read <document-id>` for introductory text or a document without headings. The full content response has a separate `version` field.

`docs read <document-id> --outline` is equivalent to `docs outline <document-id>`. Default output is plain text. Use `--json` to keep editor structure and marks, or `--quiet` to check success without output. The CLI masks contiguous DocEnv token strings in document responses. This does not change saved content. Revoke any exposed credentials in the workspace.

## How do I update one section?

Start from the configured project. Use the document ID from `docs list` and the stable heading ID from `docs outline`. Replace the example IDs before running the commands.

```sh
doc_id="your-document-id"
section_id="your-section-id"
./bin/docenv docs read "$doc_id" --section "$section_id" --json
```

**What should I keep?** Save the returned `liveVersion` and review the complete `body` array. Edit a copy of that array in a local file such as `body.json`. Keep every block you want to retain. Anything omitted before the next heading is removed. For example, a section containing only one paragraph might become

```json
[{"type":"paragraph","content":[{"type":"text","text":"Returns HTTP 201 with the checkout ID."}]}]
```

If the version you reviewed was `42`, submit it with the replacement.

```sh
./bin/docenv docs update "$doc_id" --section "$section_id" \
  --expected-live-version 42 --file body.json --json
```

Use `--file -` for standard input. The CLI accepts a JSON array of editor blocks up to a 1 MiB request limit. Markdown conversion is future work. An empty array is rejected. To intentionally remove the body while keeping the heading, replace the file option with `--clear`. These commands write immediately, including in quiet mode.

| Exit | What happened | What to do |
| --- | --- | --- |
| 0 | The server confirmed a change or an identical body. | Check `changed` and `liveVersion`. A change also returns `revisionId`. |
| 2 | Someone changed the document after your read. | Read the section again, reconcile both edits, then submit the reviewed body with its new version. Never just increment the number. |
| 1 | Another error occurred. | Check the diagnostic on stderr. If the connection failed during a write, read back before retrying. |

The version covers the whole document. A change elsewhere can also trigger a conflict. The CLI makes no automatic conflict retry. See [permissions and protected diagram links](../../docs/ai-section-updates.md) for limits.

## How does the CLI know which project I am in?

Imagine you’re working in `booking/apps/api`. You run `docenv status` and want the settings for the Booking repository. Here's how the command finds them.

1. [Root](internal/repository/root.go) asks Git for the top level of the current worktree. It works inside nested folders, submodules and linked worktrees. Git must be on your PATH for this command.
2. [Load](internal/config/config.go) reads only `.docenv/config.json` at that root. A missing file returns `nil, nil` in Go. The first value means there are no settings, and the second means nothing went wrong. A broken file returns an error instead.
3. The [status command](internal/command/status.go) passes the result to the [formatter](internal/output/status.go). It prints the local mapping or emits a JSON object. No login, network call or repository scan is needed.

### What does an unconfigured repository look like?

```json
{"root":"/work/booking","configured":false}
```

This is a successful check. Status never creates a file or changes Git. Outside a Git worktree or with invalid settings, the command exits with code 1, writes a diagnostic to standard error and leaves standard output empty.

### What belongs in the file?

Here is a version 1 example using illustrative IDs. Only the first four fields are required. Use real IDs for actual projects. Keep credentials out of this shared file.

```json
{
  "version": 1,
  "server": "https://docs.example.com",
  "projectId": "booking",
  "repositoryId": "booking-api",
  "relatedProjects": ["payments"],
  "sync": {
    "directory": "docs",
    "branch": "main",
    "includeReadme": false
  },
  "documentation": {"updateMode": "suggest"}
}
```

The server must be an HTTP or HTTPS URL without embedded credentials, query or fragment. Choose distinct related project IDs. Omit `sync` to defer setup. For sync, use a relative folder with forward slashes and a branch name. Root README inclusion defaults to false. Omit `documentation` to inherit the project setting or choose `manual`, `suggest` or `automatic`.

The reader rejects unknown fields, files over 1 MiB and symlinks for either the settings directory or file. With valid settings, JSON output includes `root`, `configured: true` and the parsed `config`. This confirms only that the local file is readable and passes validation. Use `whoami` to check the saved login. Project access and sync status checks are planned.

## What happens when I type version --json?

Imagine following this command from your terminal to the single line of JSON it returns.

```mermaid
flowchart TD
    Start[Terminal runs docenv version --json] --> Main[main.go creates the root command]
    Main --> Root[root.go registers version]
    Root --> Parse[Cobra parses the command and flags]
    Parse --> Version[version.go runs the command]
    Version --> Output[output.go formats the result]
    Output --> Stdout[JSON on standard output]
    Parse -->|Invalid arguments| Error[main.go prints to standard error and exits 1]
```

1. Start in [cmd/docenv/main.go](cmd/docenv/main.go). The Go runtime calls `main()`. We pass the version string into `command.NewRoot` and call `Execute()`. If a command returns an error, this is the one place that prints it and exits with status 1.
2. Open [internal/command/root.go](internal/command/root.go). Think of the root as a router. It registers `version`, describes the CLI, and displays help when no command is supplied. The two silence settings let our entry point report an error once.
3. Follow [internal/command/version.go](internal/command/version.go). Cobra stores the parsed flag in `asJSON` through the pointer `&asJSON`. The `RunE` function runs after argument validation and returns any error from formatting the version.
4. Finish in [internal/output/output.go](internal/output/output.go). The function takes an `io.Writer`, so the caller chooses where the result goes. A terminal gets standard output. A test can supply a memory buffer. The JSON field tag gives the public key its lowercase spelling, `version`.

The [module file](go.mod) records the Go module path, language version and dependencies. Cobra handles command parsing, go-keyring talks to the operating system credential store and x/term handles hidden terminal input. [go.sum](go.sum) records checksums. Commit both files with dependency changes.

## How do we check it?

Run these commands inside `apps/cli`.

```sh
go mod verify
go test ./...
go vet ./...
```

The [command tests](internal/command/root_test.go) build a fresh command tree per invocation. They check help, version aliases, JSON parsing, invalid arguments and output failures. Try `./bin/docenv version extra` to see the error path. It should leave standard output empty.

## How fast is this build?

Measured on an Apple M1 running macOS 27.2.1 with Go 1.27.0, darwin/arm64. The development binary used the build command above. Measurements are for this machine and this milestone only.

| Check | Result |
| --- | ---: |
| `version` median | 4.08 ms |
| `version --json` median | 4.16 ms |
| `--help` median | 4.08 ms |
| Executable | 6,852,402 bytes |
| Gzip compressed executable | 3,703,853 bytes |
| Peak resident memory for one `version` run | 5,586,944 bytes |

Each median covers 30 warm launches of the executable from an empty temporary directory with a temporary home. Python timed process launch through exit with output captured. Build time, downloads and network calls are outside these measurements. The memory sample came from `/usr/bin/time -l`. A separate network-blocked smoke test checked help, version, JSON and invalid commands without creating files in the temporary directory.
