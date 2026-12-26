# DocEnv 0.1 beta

> [!WARNING]
> **Draft. Nothing is released yet.** Check every line against the final build before publishing.

DocEnv is a self-hosted home for project documentation. Your team keeps one link for each document, whether the text comes from Git or is written in DocEnv.

This is the first public version. Try it with sample documents, keep important originals somewhere else and [back it up](documentation/getting-started/backup.md).

## What you can do

- **Publish Markdown from Git.** Preview with `docenv sync --dry-run`, then publish to the same link with `docenv sync`.
- **Write together.** Edit a document live with your teammates.
- **Arrange a project.** Place documents, shapes, arrows and frames on a shared canvas.
- **Explain with diagrams.** Keep Mermaid diagrams, drawings and images beside the text.
- **Go back.** Compare revisions, restore an earlier version and recover deleted documents from Trash.
- **Connect AI agents.** Agents search and read through MCP, and can update a section only if you allow it.
- **Use a writing standard.** Start from five optional templates.

## Known limitations

| Area | What to know |
| --- | --- |
| Large documents | One document holds about 2 MB, not counting uploaded images. If a save is refused, download your writing before you leave the page. |
| Unsaved work | It lives only in the open tab. Your browser asks before you leave, but closing it anyway discards the work. |
| AI access | New projects let agents read, not write. **Disabled** also stops people from reading documents through the command line tool. Git sync is separate. |
| Git sync | You run it yourself. Checkbox lists, HTML and images in Markdown are refused. |
| Command line tool | Build it from source with Go. |
| Phones | Tested in phone emulation only, not on real phones. |
| Browsers | Tested in Chrome. Firefox is untested. |
| Not included | Public pages, comments, email, single sign-on and automatic backups. |

## Install

You need Docker with Compose v2. Follow the [installation guide](documentation/getting-started/install.md). The images support x86-64 and ARM64 servers.

## Get help

Read [Troubleshooting](documentation/resources/troubleshooting.md), then open a GitHub issue. Report security problems [privately](SECURITY.md).
