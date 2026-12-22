---
title: Git sync
description: "Publish committed Markdown to the project canvas. Teammates can read it in DocEnv while the repository remains the source."
group: Developers
order: 5
---

## Preview the destination

After [connecting the repository](/docs/developers/), check the mapped project and account from inside the checkout. Commit your Markdown changes on the configured branch.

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
> The preview reads `HEAD` by default. If a change is missing, check whether you committed it on the configured branch.

## Publish the change

```bash
docenv sync
```

Open the returned link. A later sync of the same mapped file updates that document and records a revision. To correct a mistake, change the Markdown, commit and sync again.

## Review unexpected changes

> [!WARNING]
> If the preview reports a missing file or possible move, check the branch and path before publishing. A new path may create a separate document.

[Try a simulated sync →](/#git-sync)
