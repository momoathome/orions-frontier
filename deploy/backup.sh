#!/bin/sh
# Writes a compressed database dump to backups/ and keeps the last 14 days.
set -eu
# Dumps hold mail addresses and password hashes.
umask 077
cd "$(dirname "$0")/.."

mkdir -p backups
file="backups/orions-$(date -u +%Y%m%dT%H%M%SZ).dump"
# Written under a temporary name so a failed dump never looks like a valid backup.
docker compose -f compose.prod.yaml exec -T postgres \
  sh -c 'pg_dump -U "$POSTGRES_USER" -Fc "$POSTGRES_DB"' >"$file.tmp"
mv "$file.tmp" "$file"
# The admin panel shows the last backup but cannot see this folder. Before the first deploy with that
# table there is nowhere to note it, which must not stop the deploy.
docker compose -f compose.prod.yaml exec -T postgres \
  sh -c 'psql -q -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" \
    -c "INSERT INTO backups (size_bytes) VALUES ($1)"' sh "$(($(wc -c <"$file")))" ||
  echo "backup written, but not noted for the admin panel" >&2
find backups -name 'orions-*.dump' -mtime +14 -delete
echo "$file"
