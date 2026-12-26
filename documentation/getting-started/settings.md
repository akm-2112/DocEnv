---
title: Server settings
description: "Every setting in the .env file, what happens when you change it, and the limits you cannot change."
group: Getting started
order: 5
---

Settings live in the `.env` file in the DocEnv folder. Put each one on its own line, then apply your changes.

```bash
docker compose up -d --wait
```

## Address and port

| Setting | What it does |
| --- | --- |
| `DOCENV_PORT` | The port on the server. It only accepts connections from the server itself. The default is `8080`. |
| `APP_ORIGIN` | The exact address people open, without a path. Sign-in works only from this address, and invitation and reset links use it. The default is `http://127.0.0.1` with your port. |
| `DOCENV_PROXY_HOPS` | How many proxies stand in front of the API, from 0 to 10. DocEnv’s own Nginx is one. Add one for each proxy of yours. The default is `1`. |

Set `APP_ORIGIN` and `DOCENV_PROXY_HOPS` together when you [share DocEnv with a team](install.md#use-it-from-other-computers).

> [!WARNING]
> Do not set `DOCENV_PROXY_HOPS` higher than the real number. Visitors could then fake their address and get around the sign-in limit.

## Secrets

`scripts/init-env.sh` creates these three once. Keep them private and [back up the file](backup.md).

| Setting | What it protects, and what a change does |
| --- | --- |
| `AUTH_SECRET` | Sign-in sessions. It needs at least 32 characters. After a change, everyone signs in again. No documents are lost. |
| `DOCENV_DB_PASSWORD` | The app’s access to the database. After a change, the app stops working. |
| `POSTGRES_ADMIN_PASSWORD` | The database administrator. A change has no effect. |

> [!DANGER]
> The database keeps the two passwords it was created with. Changing `DOCENV_DB_PASSWORD` here does not change it there, so the app can no longer connect. Put the old value back to fix it.

## Fixed limits

These are part of DocEnv 0.1 and have no setting.

| Item | Limit |
| --- | --- |
| Password | 12 to 128 characters |
| Invitation link | 7 days, one use |
| Password reset link | 15 minutes, one use |
| Token or SSH key | 30 days unless you choose otherwise, up to 365 |
| Document and project names | 120 characters |
| Uploaded image | 8 MiB |
| One document | About 2 MB, not counting uploaded images |
| Mermaid diagram | 16,000 characters, 50 for each synced file |
| Search results | The first 50 matches |
| Trash | Deleted forever after 30 days |

Something not working after a change? See [Troubleshooting](../resources/troubleshooting.md).
