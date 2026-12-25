---
name: docenv
description: Write, check, find, update and sync project documentation with DocEnv. Use when asked to document something, write a guide, API reference, decision, overview or meeting notes, review a document against the team's standard, look up project knowledge, or publish Markdown to DocEnv.
---

Read `.docenv/instructions.md` at the repository root. Then do the job the user asked for.

| The user wants to | Example | Follow |
| --- | --- | --- |
| Find something | which field links to the receipt? | Find |
| Write a document | write a guide for signing in | Write, then Sync |
| Check a document | check docs/refunds.md | Check |
| Change a document in DocEnv | update the Errors section | Update a section |
| Publish Markdown | sync | Sync |

If the user gives no task, say what you can do in one line for each job and ask which they want. Run `docenv status` before you use shared documents. If the `docenv` command is missing, you can still write and check local files. Say that nothing was read from or sent to DocEnv.
