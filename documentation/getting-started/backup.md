---
title: Backup and upgrades
description: "Save a copy of your workspace, bring it back when something goes wrong and move safely to a new version."
group: Getting started
order: 6
---

Run these commands on the server, from the DocEnv folder.

> [!NOTE]
> The ready-built 0.1 beta is not published yet. Until then, add `--build` to every `docker compose up` command on this page, so Docker uses the code you have.

## Back up

Stop the app so the copy is complete, save it, then start the app again.

```bash
docker compose stop api web
(umask 077; docker compose exec -T db pg_dump -U postgres -Fc docenv > docenv.dump)
docker compose up -d --wait
```

`docenv.dump` holds everything in the workspace: documents, images, history, accounts and access. Copy it and your `.env` file somewhere private, away from the server.

> [!WARNING]
> DocEnv does not make backups for you. Make one before every upgrade, and often enough that losing the work since the last one would be acceptable.

## Restore

Restore into an empty installation of the same version or a newer one. Put your saved `.env` in the DocEnv folder first, and don’t open the setup link.

```bash
docker compose up -d --wait db
docker compose exec -T db pg_restore -U postgres -d docenv --exit-on-error < docenv.dump
docker compose up -d --wait
```

Sign in and open a few documents before you delete the old copy. If you see an “already exists” error, the database was not empty. The restore stops there and changes nothing.

Work done after the backup is not in it. Run `docenv sync` again to bring documents from Git up to date.

> [!NOTE]
> Without the saved `.env`, the data still comes back but everyone has to sign in again.

## Upgrade

1. [Make a backup](#back-up) and keep it.
1. Note the version you have now with `git rev-parse HEAD`.
1. Get the new code. Keep your `.env` file.
1. Download and start it.

```bash
docker compose up -d --wait
```

The database is updated when the app starts. Sign in and open a few documents to check it.

## If an upgrade fails

Look for the reason in both logs.

```bash
docker compose logs --tail 20 api db
```

Then roll back. Check out the version you noted, keep the same `.env` and start it.

```bash
docker compose up -d --wait
```

This is enough when a database change failed or was interrupted. Those changes apply together or not at all, so your data is as it was.

### Roll back to your backup

If the old version stops with `Migration history mismatch`, the new version had already updated the database. Restore the backup you made before the upgrade. Keep the old code in place and run these commands.

```bash
docker compose stop api web
docker compose exec -T db psql -U postgres -v ON_ERROR_STOP=1 -c 'ALTER DATABASE docenv RENAME TO docenv_failed' -c 'CREATE DATABASE docenv OWNER docenv'
docker compose exec -T db pg_restore -U postgres -d docenv --exit-on-error < docenv.dump
docker compose up -d --wait
```

This rollback deletes nothing. The updated database stays on the server as `docenv_failed`, including any work done after the backup.

[Fix another problem →](../resources/troubleshooting.md)
