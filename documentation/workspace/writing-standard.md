---
title: Writing standard
description: "Simple rules and five templates for documents people can use. Take ours, change it or bring your own."
group: Workspace
order: 9
---

This standard is optional. Use it as it is, change any part or keep your company’s own. People can copy the templates below. AI agents get the same rules from the [DocEnv skill](../developers/ai-agents.md#add-the-docenv-skill).

## Before you write

1. **Look for an existing document.** Update it instead of creating a second one.
2. **Know the reader.** Decide who will open this and what they need to do next.
3. **Choose one job.** Teach a task, describe something, record a decision or give an overview. If you need two of these, write two documents and link them.

## What every document needs

- **A title that says what it is about.** Write “Refund a payment”, not “Payments info”.
- **An opening of one to three sentences.** Say what this is, who it is for and the most important point.
- **Clear headings.** A reader should find the right part from the headings alone.
- **A real example** when something could be misunderstood. Use invented names and data.
- **Links to related documents** instead of copied text.

## How to write

- Start with the answer. Put the background after it.
- Use short sentences and common words. Explain a term the first time you use it.
- Keep one idea in each paragraph.
- Use numbered steps for actions in order, a list for options and a table for comparing.
- Tell the reader what to do: “Open Settings”, not “Settings should be opened”.
- Use the same name for the same thing everywhere.
- Add a diagram when the order or the connections are hard to explain in words. Put it directly after the paragraph it explains.

## Keep it true

- Check commands, names, numbers and examples before you share them.
- Say what you have not checked. Never guess or invent a detail to fill a section.
- Say when something is planned and not available yet.
- When something changes, change the document in the same piece of work.
- Remove text that is no longer true. History keeps the earlier version.
- Never include passwords, tokens or private customer data.

## Last check

1. Can someone new to this follow it without asking you?
2. Is every section useful? Delete the empty ones.
3. Do the links, commands and examples work?
4. Does the title still match the text?

## Templates

Copy a template into a file that ends in `.md`. In a DocEnv document, choose the three dots in the toolbar, then **Import Markdown**. Give the document a title, replace the instructions with your own text and delete the sections you do not need.

### Project overview

Give a new person a starting point.

````markdown
# Project name

Say what this project does, who it is for and why it exists, in two or three sentences.

## Start here

- Link the first document a new person should read and say why.
- Link the next one.

## How it works

Describe the main parts and how they connect. Add a diagram if there are more than three.

## Current state

Say what works today, what is being built and what is only planned.

## People and places

| What | Where or who |
| --- | --- |
| Questions about the project | Name or channel |
| Code, designs or files | Link |

## Words to know

- **Term** means this in our project.
````

### Guide

Help someone finish a task.

````markdown
# Do a specific task

Say who needs this guide and what they will have at the end.

## Before you start

- List the access, tools and information the reader needs.

## Steps

1. Give one action and say what the reader should see after it.
2. Give the next action.

## Check that it worked

Describe something the reader can see or run that proves it worked.

## If something goes wrong

| What you see | What to do |
| --- | --- |
| The message or problem | How to fix it |
````

### API endpoint

Tell a developer how to call an endpoint.

````markdown
# METHOD /path

Say what this endpoint does, who calls it and what it changes.

## Access

Say how to sign the request and which permission is needed. Use placeholders for secrets.

## Request

| Field | Where | Type | Required | Rules and default |
| --- | --- | --- | --- | --- |
| name | body | string | Yes | 1 to 100 characters |

```http
METHOD /path
Content-Type: application/json

{ "name": "Sample" }
```

## Success

Give the status and an example. Explain fields that can be empty, and paging if there is any.

```json
{ "id": "sample-1", "name": "Sample" }
```

## Errors

| Status | Code | Why it happens | What the caller should do |
| --- | --- | --- | --- |
| 400 | invalid_name | The name is missing or too long | Fix the name and send it again |

Say whether it is safe to send the same request twice.
````

### Decision

Record what was chosen and why.

````markdown
# We will do this specific thing

**Status:** Proposed, accepted or replaced. **Date:** YYYY-MM-DD. **Decided by:** names.

Give the decision in one or two sentences.

## Why we needed to decide

Describe the problem, the limits and what would happen if we did nothing.

## Why we chose this

Give the reasons that mattered most and what we give up.

## Other options

| Option | Why we did not choose it |
| --- | --- |
| Name of the option | The reason |

## What changes now

- Link the documents, code or work this affects.
- Say what would make us look at this decision again.
- Link the earlier decision if this one replaces it.
````

### Meeting notes

Share what was agreed and who does what.

````markdown
# Topic, YYYY-MM-DD

**People:** names. Say why you met in one sentence.

## What we decided

- Write each decision as a full sentence. Give a big decision its own document and link it here.

## What happens next

| Action | Who | By when |
| --- | --- | --- |
| One clear task | Name | YYYY-MM-DD |

## Still open

- Write each question and who will find the answer.

## Notes

Keep only the details that explain the decisions above.
````

## Use your own standard

In a repository with the [DocEnv skill](../developers/ai-agents.md#add-the-docenv-skill), add your version as a file with the same name in `.docenv/overrides/`. Use `standard.md` for the rules or a template name such as `guide.md`.

Your text is added to ours, and yours wins when they disagree. To use only yours, start the file with this.

```markdown
---
mode: replace
---
```

Commit the file so your whole team and its agents use it.
