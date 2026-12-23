#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
umask 077
set -C
auth=$(openssl rand -hex 32)
db=$(openssl rand -hex 32)
admin=$(openssl rand -hex 32)
printf 'AUTH_SECRET=%s\nDOCENV_DB_PASSWORD=%s\nPOSTGRES_ADMIN_PASSWORD=%s\n' "$auth" "$db" "$admin" > .env
