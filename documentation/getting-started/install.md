---
title: Installation
description: "Run DocEnv on your own computer with Docker Compose, create the first admin account and keep your data safe."
group: Getting started
order: 4
---

## Before you start

> [!NOTE]
> DocEnv 0.1 is still in development. Try it with sample documents first. The ready-built version is not published yet, so your first start builds DocEnv from source.

You need Git, Docker with Compose v2, OpenSSL and a terminal with a POSIX shell. The database, API and web app all run in containers.

### Server requirements

| Item | What you need |
| --- | --- |
| Memory | 2 GB, or 4 GB to build from source |
| Processor | 2 cores, x86-64 or ARM64 |
| Disk | 5 GB free, plus room for your images and backups |

Docker downloads a ready-built DocEnv. If it cannot, it builds DocEnv from source, which needs more memory. In our test that build failed with 2 GB and passed with 3 GB. Once running, DocEnv used about 300 MB with ten people writing in the same document.

> [!TIP]
> On a Mac or Windows computer, Docker Desktop has its own memory limit. Check it in Docker Desktop’s settings under **Resources**.

## Start DocEnv

Start Docker, then download DocEnv and create its settings.

```bash
git clone https://github.com/akm-2112/DocEnv.git
cd DocEnv
./scripts/init-env.sh
```

The script saves three random secrets in a file named `.env`. It prints nothing when it works. Run it only once. A second run stops with an error and leaves your secrets as they are.

> [!TIP]
> If port 8080 is already in use, add `DOCENV_PORT=8090` on a new line in `.env`, replacing any existing `DOCENV_PORT` line. Use that port in the addresses below.

Start DocEnv.

```bash
docker compose up -d --wait
```

This prepares the app and the database, and waits until everything is ready. Until the beta is published, you see “denied” messages first. That is normal. Docker then builds DocEnv from source, which can take several minutes.

## Create the admin account

Print the one-time setup link.

```bash
docker compose logs api | grep 'DocEnv setup:' | tail -1
```

1. Open the link on the same computer.
1. Name your workspace and create the first admin account. The password needs at least 12 characters.
1. Open `http://127.0.0.1:8080` and sign in. Use this exact address, because `localhost` does not work.

> [!DANGER]
> Anyone with the setup link can create the admin account until you finish this step. Do not share the link or the logs that contain it.

Next, create a project, [connect your repository](../developers/developers.md) and [invite a teammate](../workspace/access.md).

## Stop and start again

```bash
docker compose down
docker compose up -d --wait
```

Your documents stay in a Docker volume named `data`.

If the server reboots, DocEnv starts again with Docker. If you stop it yourself, it stays off until you start it.

> [!DANGER]
> `docker compose down -v` deletes the volume and every document in it. A volume is not a backup. [Make one](backup.md) before you rely on DocEnv.

## Check that it works

```bash
docker compose ps
curl -fsS http://127.0.0.1:8080/api/ready
```

All three services should be healthy, and the second command should print `{"status":"ready"}`. If something fails, see [Troubleshooting](../resources/troubleshooting.md).

## Use it from other computers

DocEnv only accepts connections from its own computer. To share it with a team, you need a domain, a certificate and an HTTPS proxy on the same server.

Add these lines to `.env`, with your own address. The second one tells DocEnv there is a proxy in front, so its sign-in limit applies to each visitor instead of the whole team.

```bash
APP_ORIGIN=https://docs.example.com
DOCENV_PROXY_HOPS=2
```

See [Server settings](settings.md) for every option.

This is a working Nginx example. Change the address and the certificate paths.

```nginx
server {
    listen 443 ssl;
    server_name docs.example.com;

    ssl_certificate     /etc/ssl/docenv/fullchain.pem;
    ssl_certificate_key /etc/ssl/docenv/privkey.pem;

    client_max_body_size 8m;

    location / {
        proxy_pass http://127.0.0.1:8080;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_buffering off;
        proxy_read_timeout 60s;
    }
}
```

Run `docker compose up -d --wait`, reload Nginx and open the new address. The old one no longer accepts sign-ins.

> [!NOTE]
> We tested this setup with Nginx on one computer. If you use another proxy, it must allow 8 MiB uploads, pass live updates through without buffering and add each visitor’s address to `X-Forwarded-For`.

[Make your first backup](backup.md) or [learn how the canvas works](../workspace/canvas.md).
