#!/usr/bin/env bash
# Copies the accounts to backups/, while the service runs. Copies older than 30 days are deleted.
set -euo pipefail
cd "$(dirname "$0")"

# The copies hold the accounts: nobody else on the server may read them.
umask 077
mkdir -p backups
file="backups/accounts-$(date +%Y%m%d-%H%M%S).db"
trap 'rm -f "$file.part"' EXIT
docker compose exec -T academy-accounts python -m accounts.backup > "$file.part"
mv "$file.part" "$file"
find backups -name 'accounts-*.db' -mtime +30 -delete
echo "$file"
