#!/usr/bin/env bash
# Puts a copy of the accounts back: ./restore.sh backups/accounts-….db
# The copy is checked first. The accounts of today are replaced, but their database is kept beside the new one.
set -euo pipefail
cd "$(dirname "$0")"

file="${1:?usage: ./restore.sh backups/accounts-….db}"
[ -s "$file" ] || { echo "restore.sh: $file is missing or empty" >&2; exit 1; }
docker compose run --rm --no-deps -T academy-accounts python -m accounts.restore check < "$file"
docker compose stop academy-accounts
docker compose run --rm --no-deps -T academy-accounts python -m accounts.restore swap < /dev/null
docker compose up -d --force-recreate academy-accounts
