---
title: Documents
description: "Write together on a continuous page. Share one link that stays useful as the document changes."
group: Workspace
order: 8
---

## Start on the canvas

On the canvas, choose **Document** and click where the card should go. Give it a title and start writing. Choose **Full screen** for more room and an outline of your headings.

DocEnv saves as you type. The header shows **Saved** when your work is on the server.

![A document in full screen, with an outline of its headings on the left and the toolbar above the text](../images/document.webp)

## Format your text

Use the toolbar above the page, or type these at the start of a line.

| Type | To get |
| --- | --- |
| `## ` | A heading. Use one to six `#` signs |
| `- ` | A bulleted list |
| `1. ` | A numbered list |
| `> ` | A quote |
| ```` ``` ```` | A code block |

The three dots at the end of the toolbar hold the rest, such as inline code and quotes on a small screen.

## Add a table

Choose the three dots, then **Insert table**. It starts with three columns and a header row. Click inside the table and open the same menu to add or remove rows and columns.

## Add links and images

Select some text and choose **Link** to turn it into a link. Use a full web address, an email address or a path such as `/docs/setup`.

To add an image, paste it, drop it on the page or choose **Image**. You can use PNG, JPEG or WebP files up to 8 MiB each. Add **Alternative text** in the image menu so people who can’t see the picture know what it shows.

For a drawing or a flowchart, see [Diagrams](diagrams.md).

## Work with a teammate

[Invite a teammate](access.md) with View or Edit access. Use **Copy document link** in the document header. The link opens that document and respects project permissions.

When two editors work together, live cursors show who is writing where. Undo applies to your own edits.

> [!WARNING]
> Wait for the document to finish saving before you close or reload the tab. Unsaved edits live only in that tab. Your browser asks before you leave with unsaved work.

## Move Markdown in and out

Starting from an empty page? Copy a [template](writing-standard.md#templates).

Choose the three dots in the toolbar, then **Import Markdown** or **Export Markdown**.

Importing adds the file to the end of the document, so it never replaces your team’s work. Mermaid blocks go to the **Diagrams** panel. Files with embedded HTML or task lists are refused. A file can be up to 256 KB.

Exporting keeps headings, lists, quotes, links, tables and code. Some things don’t travel:

- Excalidraw drawings are left out. Mermaid diagrams are added at the end.
- Links between a passage and its diagram are lost.
- Images uploaded to DocEnv keep an address that only works in your workspace.

## Keep a record of decisions

Create a named checkpoint before a rewrite. In revision history, preview an older version and compare it with the current document before restoring. A restore creates a backup. See [History and recovery](history.md).

For a document owned by a repository, make the change in Markdown and use [Git sync](../developers/git-sync.md).

[Try an API handoff →](../resources/cookbook.md)
