#!/usr/bin/env bash
# Saves the accounts, if they run. Then updates these files from Git, the images and the containers.
set -euo pipefail
cd "$(dirname "$0")"

# In a function: bash has read all of it before `git pull` may replace this file.
main() {
    if docker compose ps --services --status running | grep -x academy-accounts > /dev/null; then
        ./backup.sh
    fi
    git pull --ff-only
    docker compose pull
    docker compose up -d --remove-orphans
}

main
exit
