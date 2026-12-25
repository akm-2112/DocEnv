---
title: Is DocEnv for you?
description: "What DocEnv does well, what the 0.1 beta leaves out and when another tool is the better choice."
group: Getting started
order: 2
---

## A good fit

DocEnv suits a small team that builds something and needs one place to explain it.

- **Your docs change with your code.** Keep Markdown in Git, run one command and the same link shows the new version.
- **Diagrams matter.** A diagram sits beside the paragraph it explains, and documents connect on a shared [canvas](/docs/canvas/).
- **You use AI agents.** They read the sections you allow through [MCP](/docs/ai-agents/), and you decide whether they can write.
- **Your docs must stay on your server.** Text, images, accounts and history live in your own database.

## What 0.1 leaves out

| Not included | What to do instead |
| --- | --- |
| Public pages. Every reader signs in. | Use a static site for public documentation |
| Email. DocEnv never sends any. | Copy [invitation and reset links](/docs/access/) yourself |
| Single sign-on (SSO) | Each person has an email and password |
| Comments | Edit together, or talk in your team chat |
| Editing without a connection | Reconnect to save. Keep the tab open until then |
| Search across projects | [Search](/docs/canvas/) inside one project |
| Automatic Git sync | Run [`docenv sync`](/docs/git-sync/) after a change |
| Automatic backups | Schedule the [backup commands](/docs/backup/) yourself |
| A phone app | Use the website in your phone’s browser |

## When to choose something else

- **You don’t want to run a server.** Self-hosting means that updates, backups and security are your job. A hosted tool such as Notion does this for you.
- **You need a wiki for a large company.** Look at a mature project such as [Outline](https://www.getoutline.com/) or [Docmost](https://docmost.com/), and check which features need a paid plan.
- **You publish docs for the public.** Use a static site generator such as [Docusaurus](https://docusaurus.io/) or [Starlight](https://starlight.astro.build/).
- **You need years of proven stability.** DocEnv 0.1 is a beta. Keep important originals somewhere else too.

Still a fit? [Install DocEnv](/docs/install/) and try it with sample documents.
