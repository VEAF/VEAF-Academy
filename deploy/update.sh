#!/usr/bin/env bash
# Updates these files from Git, then the images, then the containers.
set -euo pipefail
cd "$(dirname "$0")"

# In a function: bash has read all of it before `git pull` may replace this file.
main() {
    git pull --ff-only
    docker compose pull
    docker compose up -d --remove-orphans
}

main
exit
