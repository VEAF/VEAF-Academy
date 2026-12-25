#!/usr/bin/env bash
# Puts a copy of the accounts back: ./restore.sh backups/accounts-….db
# The accounts of today are lost: run ./backup.sh first to keep them.
set -euo pipefail
cd "$(dirname "$0")"

file="${1:?usage: ./restore.sh backups/accounts-….db}"
[ -s "$file" ] || { echo "restore.sh: $file is missing or empty" >&2; exit 1; }
docker compose stop academy-accounts
docker compose run --rm --no-deps -T academy-accounts sh -c \
    'cat > /data/new.db && rm -f /data/accounts.db-wal /data/accounts.db-shm && mv /data/new.db /data/accounts.db' < "$file"
docker compose up -d --force-recreate academy-accounts
