#!/bin/sh
# Usage: deploy.sh <full-commit-sha>. Checks that commit out, backs up the database and starts its
# images. GitHub calls it over SSH after every merge to main.
set -eu
cd "$(dirname "$0")/.."

sha="${1:-}"
case "$sha" in
  *[!0-9a-f]*) sha='' ;;
esac
[ "${#sha}" -eq 40 ] || { echo "usage: deploy.sh <full-commit-sha>" >&2 && exit 2; }

if [ "${CHECKED_OUT:-}" != "$sha" ]; then
  # Held until the deploy ends, also across the exec below.
  exec 9>.git/deploy.lock
  flock -n 9 || { echo "another deploy is running" >&2 && exit 1; }
  git fetch --quiet origin main
  # Only merged commits, so a leaked deploy key cannot start anything else.
  git merge-base --is-ancestor "$sha" origin/main || { echo "$sha is not on main" >&2 && exit 1; }
  git checkout --quiet --detach "$sha"
  # Go on with the script and compose file of that commit.
  CHECKED_OUT="$sha" exec deploy/deploy.sh "$sha"
fi
export IMAGE_TAG="$sha"

docker compose -f compose.prod.yaml pull --quiet api web
# Migrations only go forward; this dump is the way back.
if [ -n "$(docker compose -f compose.prod.yaml ps -q postgres)" ]; then deploy/backup.sh; fi
docker compose -f compose.prod.yaml up -d --wait --wait-timeout 180
sed -i "s/^IMAGE_TAG=.*/IMAGE_TAG=$IMAGE_TAG/" .env
docker compose -f compose.prod.yaml ps
