# Run the 0.1 development build with Docker Compose

Use a fresh installation for evaluation with fictional data. This milestone covers one server and one API process. A clean installation on macOS arm64 has been tested over loopback HTTP. The public beta still needs recovery, security and independent installation trials.

## First start

Install Docker with Compose v2 or newer supporting `up --wait`, a POSIX shell and OpenSSL. Start Docker. From the repository root run the following commands.

```sh
./scripts/init-env.sh
docker compose config --quiet
docker compose up -d --wait
docker compose ps
docker compose logs api | grep 'DocEnv setup:' | tail -1
```

Compose downloads the images named in [compose.yaml](../compose.yaml). If they are missing or not published, it builds them from this checkout, which needs about 3 GB of memory. An image that is already on the machine is used as it is, so **add `--build` whenever you run code that is not a published release**. Add `--no-build` to stop instead of building.

The first command generates three random secrets in a private, ignored `.env` and refuses to overwrite it. Skip it on subsequent starts. An existing file must contain the three values in [.env.example](../.env.example). Preserve this file separately from the database. Editing database passwords here does not rotate existing database roles. Avoid sharing logs or rendered Compose configuration.

Open the latest setup link privately on this machine. It contains a one-time token. Create the workspace and first administrator, then sign in at [DocEnv](http://127.0.0.1:8080). Restarting the API before setup issues a replacement link. The setup endpoint closes after initialization.

Only Nginx publishes a port, bound to loopback. Change `DOCENV_PORT` in `.env` before startup if 8080 is occupied. The default origin follows that port. Use the exact configured hostname for sign-in and the [separately built CLI](../apps/cli/README.md). For a remote server, terminate TLS at a trusted proxy, set `APP_ORIGIN` to the external HTTPS origin without a path and forward the entire site including setup, API and event streams. Disable event buffering, allow idle times above 20 seconds and support 8 MiB uploads. Verify this configuration independently before external use.

Sign-in attempts are limited per visitor. Compose counts Nginx as one proxy. When you add a TLS proxy in front, set `DOCENV_PROXY_HOPS=2` in `.env` and make that proxy append the visitor's address to `X-Forwarded-For`. Otherwise every visitor shares one limit. Do not raise the number without the extra proxy, because visitors could then fake their address.

## Verify and restart

```sh
curl -fsS http://127.0.0.1:8080/api/health
curl -fsS http://127.0.0.1:8080/api/ready
docker compose exec db psql -U postgres -d docenv -c 'SELECT count(*) FROM docenv_migrations'
docker compose down
docker compose up -d --wait
docker compose logs api | grep 'migrations applied'
```

Health checks the process. Readiness queries the repository table after migrations. For a restart trial, save a document and its URL before stopping, then reopen that URL after startup. The project-scoped data volume survives normal shutdown. Keep the Compose project name stable. Removing volumes deletes the database. A volume alone is not a backup.

## Back up and restore

Stop the app so the backup is complete, save the database, then start the app again.

```sh
docker compose stop api web
(umask 077; docker compose exec -T db pg_dump -U postgres -Fc docenv > docenv.dump)
docker compose up -d --wait
```

The file holds every document, image, account and password hash. Keep it private and off this machine. Back up `.env` separately. Without the same `AUTH_SECRET`, everyone has to sign in again.

Restore into an empty installation only, using the same or a newer version. Put the saved `.env` in place first and do not open the setup link.

```sh
docker compose up -d --wait db
docker compose exec -T db pg_restore -U postgres -d docenv --exit-on-error < docenv.dump
docker compose up -d --wait
```

An "already exists" error means the database was not empty. The restore stops there and leaves its data alone.

Check sign-in and a few documents before deleting the old copy. Work done after the backup is not in it. Run `docenv sync` again to bring Git documents up to date.

## Recover an administrator

A forgotten admin password can only be reset on the server. Use the admin's email.

```sh
docker compose exec api npm run -s reset-password -- you@example.com
```

Open the printed link within 15 minutes and choose a new password. The link works once. It ends every session and revokes that account's tokens and SSH keys. Treat the output as a secret. Admins can create links for other members under **Settings → Workspace members**.

## Publish the images

[The release workflow](../.github/workflows/release.yml) starts when a version tag is pushed. It runs every test, publishes the API and web images for x86-64 and ARM64 to GitHub’s registry, then installs them without building and repeats the browser test. Only the maintainer decides when to push a tag.

1. Set the same new version on both `image` lines in [compose.yaml](../compose.yaml) and commit it. Never reuse a published version.
2. Push that commit, wait for the tests, then push the matching tag, such as `v0.1.0-beta.1`.
3. After the first release, open each package’s settings on GitHub and change its visibility to public. New packages start private, and people cannot download them until you do this.
4. Install the release on another machine with `docker compose up -d --no-build --wait`.

To use a copy of the images in another registry, set `DOCENV_IMAGES` in `.env` to its address, such as `registry.example.com/docenv`.

## Migration contract

On API container start, [the runner](../apps/api/src/migrations.ts) takes a PostgreSQL transaction advisory lock, checks ordered filenames and checksums, and applies pending files and their ledger rows in one transaction. Concurrent starts serialize. An error rolls back the batch and prevents the API from starting. Review the failed filename in API logs. Restore the expected migration files or correct a new unapplied migration, then rebuild. Never edit applied migrations or invent ledger rows.

Use the built-in database for a new instance. A manually populated database without a ledger is intentionally refused. Keep existing DBngin data on its current setup. Converting a legacy installation requires a separately tested migration plan. No automated adoption or downgrade is provided.

## Upgrade and roll back

For future upgrades, verify a restorable backup first, keep the previous code and secrets, stop old writers and start the new code with `docker compose up -d --wait`. Add `--build` for code that is not a published release. Check readiness, roles, links and uploads. Upgrades from `b259a92` have been rehearsed with data, including the failures below.

If the upgrade fails, look for the reason in both logs.

```sh
docker compose logs --tail 20 api db
```

Put the previous code back, keep the same `.env` and start it.

```sh
docker compose up -d --wait
```

Database changes apply together or not at all, so this is enough when one of them failed or was interrupted. If the API log says `Migration history mismatch`, the database was already upgraded. Restore the backup you made before the upgrade. These commands keep the upgraded database under another name.

```sh
docker compose stop api web
docker compose exec -T db psql -U postgres -v ON_ERROR_STOP=1 -c 'ALTER DATABASE docenv RENAME TO docenv_failed' -c 'CREATE DATABASE docenv OWNER docenv'
docker compose exec -T db pg_restore -U postgres -d docenv --exit-on-error < docenv.dump
docker compose up -d --wait
```

Work done after the backup stays only in `docenv_failed`. Once you no longer need it, remove it. This cannot be undone.

```sh
docker compose exec -T db psql -U postgres -c 'DROP DATABASE docenv_failed'
```
