---
title: Troubleshooting
description: "Find the message you see and what to do about it."
group: Resources
order: 18
---

## Installing

### The setup link is gone or doesn’t work

Restart the API before you create the admin account. It prints a new link and the old one stops working.

```bash
docker compose restart api
docker compose logs api | grep 'DocEnv setup:' | tail -1
```

No link appears once a workspace exists. Sign in instead.

### The port is already in use

Add `DOCENV_PORT=8090` to `.env`, or any free port, and run `docker compose up -d --wait` again.

### `init-env.sh` says the file exists

Your `.env` is already there. Keep it and skip that command. It holds the passwords your database was created with, so a new file would lock the app out. See [Server settings](../getting-started/settings.md#secrets).

### The build stops with “heap out of memory”

Docker could not download the ready-built app, so it tried to build it with too little memory. Check the reason with `docker compose pull`. To build from source, you need [4 GB of memory](../getting-started/install.md#server-requirements).

### The app doesn’t start

Read the last lines of both logs.

```bash
docker compose logs --tail 20 api db
```

`Migration history mismatch` means the database belongs to a different version of DocEnv. See [If an upgrade fails](../getting-started/backup.md#if-an-upgrade-fails).

## Signing in

### “Couldn’t sign in. Try again.”

Check the address. DocEnv only accepts the exact one it was set up with, so `localhost` fails when it expects `127.0.0.1`. For a server with its own domain, that is `APP_ORIGIN` in `.env`.

### “Too many attempts.”

Wait ten seconds, then try again. If the whole team sees this at once, the server counts everyone as one visitor. Check [the proxy settings](../getting-started/install.md#use-it-from-other-computers).

### You forgot your password

Ask a workspace admin for [a reset link](../workspace/access.md#reset-a-forgotten-password). If you are the admin, run this on the server with your own email and open the link it prints.

```bash
docker compose exec api npm run -s reset-password -- you@example.com
```

## Writing

### “Retrying unsaved changes…”

The connection dropped. Keep the tab open. DocEnv tries again by itself and shows **Saved** when it succeeds. If you must leave, choose **Download draft** first.

### “Too large to save” or “Save rejected”

DocEnv has stopped trying to save. Choose **Download draft** before you leave the page. You get a Markdown file with your writing, without drawings and image files.

- **Too large to save:** the document reached its limit of about 2 MB. Reload, then [import your writing](../workspace/documents.md#move-markdown-in-and-out) into several smaller documents. Each imported file can be up to 256 KB.
- **Save rejected:** your access may have changed. Reload and check whether you can still edit.

### You can’t type in a document

Look at the document header and your access.

- **Git synced · Text read only:** the text comes from a repository. [Change it in Git](../developers/git-sync.md).
- **View access:** ask a workspace admin for Edit access.

### An image is refused

Use a still PNG, JPEG or WebP image, up to 8 MiB and 25 megapixels.

### A Markdown file is refused

Remove embedded HTML and task lists. An imported file can be up to 256 KB. See [what Markdown keeps](../workspace/documents.md#move-markdown-in-and-out).

## Git sync and tools

### The preview works but publishing is refused

The preview says **Preview only** when you can’t publish. You need [Edit access and a token with **Publish from Git**](../developers/git-sync.md#before-you-start). A token can’t be changed, so create a new one if yours lacks it.

### A token stopped working

Tokens expire on the date you chose. They are also revoked by a password reset or when an account is deactivated. Open **Settings → Developer** to check, then create a new one.

Still stuck? Ask the person who runs your DocEnv server.
