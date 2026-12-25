---
title: History and recovery
description: "See how a document changed, compare it with the current version and bring earlier work back."
group: Workspace
order: 10
---

## Read the timeline

Open a document and choose **Revision history**. The timeline includes human edits, agent updates, Git syncs, restores and the checkpoints you name. Filter it to find one kind of change.

Select a revision to preview it. Choose **Compare** to see what was added and removed since then. Previewing and comparing never change the document.

![Revision history with an older checkpoint compared to the current version](../images/history.webp)

## Name a checkpoint

Save a checkpoint before a large rewrite. In the history sidebar choose **Name checkpoint**, enter a name and select **Save current version**. Cleanup of old revisions keeps named checkpoints.

## Restore a document

For a document written in DocEnv, select a revision and choose **Restore**. This replaces the title, text and diagrams for everyone. DocEnv saves the current version in history first, so you can go back.

If someone edits the document while you decide, DocEnv stops and asks you to review the latest changes.

## Recover a synced document

A document synced from Git has two parts, and each one is recovered in its own place.

| What you need back | Where to recover it |
| --- | --- |
| Title, text or Mermaid diagrams | Revert the change in Git, then run `docenv sync` |
| Drawings and images added in DocEnv | Choose **Restore visuals** in revision history |

**Restore visuals** replaces the current drawings and images with the ones from the selected revision. The latest text from Git stays as it is.

## Reconnect a drawing or image

When synced text changes, DocEnv reconnects drawings and images to passages with the same or very similar wording. It asks you to review the rest.

1. On the project canvas, open the menu beside the project name and choose **Visual link health** to list the links that need review.
1. Select a link to open its document.
1. Check a suggested passage with **Show in document**, then choose **Use passage**. You can also select different text and choose **Link selected text**.

## Recover unsaved edits

If your session expires while you are writing, sign in with the same account in the same tab and choose **Recover draft**.

> [!WARNING]
> Unsaved edits live only in the open tab. Reloading or closing it discards them. Copy important text before you leave.
