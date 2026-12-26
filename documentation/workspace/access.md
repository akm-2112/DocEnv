---
title: Projects and access
description: "Invite teammates to a project, choose what they can do and change or remove their access."
group: Workspace
order: 12
---

## Choose an access level

| Access | What a teammate can do |
| --- | --- |
| View | Read documents, search the project and compare revisions |
| Edit | Everything in View, plus create, edit, connect and restore documents |

Access applies to the whole project. Workspace admins can open every project in the workspace.

## Invite a teammate

A workspace admin creates the invitation.

1. On the Projects page, open the project’s actions menu and choose **Members and invites**.
1. Under **Invite someone new**, choose View or Edit, then **Generate invite link**.
1. Copy the link and send it to your teammate. DocEnv does not send email.
1. Your teammate opens it and creates an account, or chooses **I already have an account** to sign in.

Each link works once and expires after seven days. Use **Revoke** to cancel an unused link, or **Replace** to cancel it and create a new one.

If your teammate already has an account, use **Add someone from the workspace** on the same page instead.

## Change or remove access

Workspace admins manage people in **Settings**, the gear button at the top right.

![The Project members page, with each person’s access and a form to create an invite link](../images/members.webp)

- **Project members:** switch someone between View and Edit, or remove them from the project. Their open tabs update at once.
- **Workspace members:** make someone an admin, or choose **Deactivate** when they leave.

Deactivating signs a person out everywhere and permanently revokes their tokens and SSH keys. Their documents and history stay. If you reactivate them, you choose which projects they get back.

> [!NOTE]
> You can’t change your own role or deactivate yourself. Ask another admin, so the workspace always has one.

## Share a document

Choose **Copy document link** in the document header. The link stays the same when the content changes. Only people with access to the project can open it.

## Manage your account

Choose the gear button at the top right, then **Account**. You can change your display name, theme and password there. Your email stays the same.

Changing your password signs out your other devices. If you only want to end those sessions, choose **Sign out other devices**. Personal tokens and SSH keys keep working until you revoke them.

### Reset a forgotten password

Ask a workspace admin for a reset link. DocEnv does not send email.

1. The admin opens **Settings → Workspace members** and chooses the key button beside your name.
1. They send you the link privately. It works once and expires after 15 minutes.
1. Open it, choose a new password and sign in.

A reset signs you out everywhere and revokes your tokens and SSH keys.

> [!NOTE]
> Admins can’t reset another admin’s password. Whoever runs the server can create that link with a [server command](https://github.com/akm-2112/DocEnv/blob/main/docs/self-hosting.md).

## Give a tool access

The CLI and AI agents use your account, limited to the projects you choose.

1. Choose the gear button at the top right, then **Developer**.
1. Choose **New token**, name it and set when it expires.
1. Choose what it can do in each project: **Git only**, **AI read** or **AI read and write**.
1. To let it publish Markdown, also choose **Publish from Git**. This covers every repository in the project and needs Edit access.
1. Copy the token. DocEnv shows it once.

The same page shows when each token or SSH key was last used and has setup commands to copy. Revoke anything you no longer use.

> [!DANGER]
> A token gives its holder the access you selected. Keep it out of Git, chat and shared configuration files.

[Connect the CLI](../developers/developers.md) or [set up an AI agent](../developers/ai-agents.md).
