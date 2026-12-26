#!/usr/bin/env bash
# Saves the accounts, if there are any. Then updates these files from Git, the images and the containers.
# Without a copy of the accounts, it stops. To update all the same: ./update.sh --without-backup
set -euo pipefail
cd "$(dirname "$0")"

# In a function: bash has read all of it before `git pull` may replace this file.
main() {
    # In .env, or still running.
    local services
    services="$(docker compose config --services)
$(docker compose ps --services --status running)"
    if [ "${1:-}" != --without-backup ] && grep -x academy-accounts <<< "$services" > /dev/null; then
        if ! ./backup.sh; then
            echo 'update.sh: the accounts could not be saved, so nothing was updated.' >&2
            echo 'Start them with ./start.sh, and try again. If they cannot start: ./update.sh --without-backup' >&2
            exit 1
        fi
    fi
    git pull --ff-only
    docker compose pull
    docker compose up -d --remove-orphans
}

main "$@"
exit
