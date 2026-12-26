---
title: Git sync
description: "Publish committed Markdown to the project canvas. Teammates can read it in DocEnv while the repository remains the source."
group: Developers
order: 14
---

## Before you start

Publishing needs both of these. A preview works for any member whose token includes the project.

- Edit access to the project
- A [token or SSH key](../workspace/access.md#give-a-tool-access) with **Publish from Git** for the project

Git sync works with any **AI permissions** setting, even **Disabled**.

## Preview the destination

After [connecting the repository](developers.md), check the mapped project and account from inside the checkout. Commit your Markdown changes.

```bash
docenv status
docenv whoami
```

Preview the proposed changes. This example shows a repository with two new guides.

```console
$ docenv sync --dry-run
Dry run · HEAD 3b2618f · "docs/"
Root README.md is outside the selection.
  create     "docs/checkout.md"
  create     "docs/payments.md"
2 files · 2 create · Nothing published.
```

> [!TIP]
> Sync reads the latest commit on the branch you have checked out. If a change is missing, check your branch and whether you committed the file.

## Publish the change

```bash
docenv sync
```

Open the returned link. A later sync of the same mapped file updates that document and records a revision. To correct a mistake, change the Markdown, commit and sync again.

Each file is published separately. If DocEnv rejects one, sync publishes the others and lists the rejected file with the reason. Fix it, commit and run the command again.

## Check your Markdown

Sync supports headings, lists, links, tables, code blocks and Mermaid. The first level-one heading becomes the title. DocEnv rejects a file that contains any of these, and its last published version stays in place.

| Not supported | Use this instead |
| --- | --- |
| Checkbox lists | Normal bullets |
| HTML, including comments and `<br>` | Markdown, or backticks around code and `<names>` |
| Images | Add them from the **Diagrams** panel in DocEnv |
| Links that are not web, email or relative, such as `tel:` | Plain text |

The preview checks this on your computer and marks the line to fix.

```console
  create     "docs/checklist.md"
               ! line 3: checkbox lists are not supported. Use normal bullets
```

To leave a file out of sync, add its path to a `.docenvignore` file at the repository root.

Put a Mermaid block directly after a paragraph to link the two.

## Review unexpected changes

> [!WARNING]
> If the preview reports a missing file or possible move, check the branch and path before publishing. A new path may create a separate document.

If you delete a file from Git, its last published version stays in DocEnv. An editor can then move it to Trash.

[Try a simulated sync →](https://docenv.vercel.app/#git-sync)
