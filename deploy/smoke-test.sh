#!/bin/sh
# Boots the production images against an empty database, behind Caddy on https://localhost.
set -eu
cd "$(dirname "$0")/.."

export IMAGE_TAG=smoke DOMAIN=localhost POSTGRES_USER=smoke POSTGRES_DB=smoke
export POSTGRES_PASSWORD="$(openssl rand -hex 16)" JWT_SECRET="$(openssl rand -hex 32)"
export WORLD_SEED="$(openssl rand -hex 16)" ADMIN_EMAIL=admin@smoke.test
export ADMIN_PASSWORD="$(openssl rand -hex 16)"
export SMTP_URL=smtp://localhost:25 MAIL_FROM=smoke@smoke.test
# Docker picks free ports, because 443 is sometimes taken on GitHub's runners.
export HTTP_PORT=0 HTTPS_PORT=0
# Only the shape matters here, no notification is sent.
export VAPID_PUBLIC_KEY="$(printf 'B%.0s' $(seq 87))" VAPID_PRIVATE_KEY="$(printf 'A%.0s' $(seq 43))"
compose="docker compose -f compose.prod.yaml -p orions-frontier-smoke --env-file /dev/null"
base=https://localhost
dump="$(mktemp)"

fail() {
  echo "FAILED: $1" >&2
  exit 1
}

for target in api web; do
  docker build --target "$target" --build-arg PUBLIC_DOMAIN=localhost --build-arg RELEASE=smoke \
    --build-arg OPERATOR_NAME=Smoke --build-arg 'OPERATOR_ADDRESS=Street 1|12345 Town' \
    --build-arg CONTACT_EMAIL=smoke@smoke.test --build-arg HOSTING_PROVIDER=Smoke \
    --build-arg MAIL_PROVIDER=Smoke \
    -t "ghcr.io/momoathome/orions-frontier-$target:smoke" .
done

cleanup() {
  [ "$?" -eq 0 ] || $compose logs --tail 50
  $compose down --volumes
  rm -f "$dump"
}
trap cleanup EXIT

$compose up -d --no-build --pull missing --wait --wait-timeout 180

port="$($compose port web 443)"
port="${port##*:}"
# The addresses stay the real ones without a port, only the connection goes to the port above.
curl() {
  command curl --connect-to "::127.0.0.1:$port" "$@"
}

curl -fsSk "$base/api/health" >/dev/null || fail "api through Caddy"
curl -fsSk "$base/api/auth/login" -H 'Content-Type: application/json' \
  -d "{\"email\":\"$ADMIN_EMAIL\",\"password\":\"$ADMIN_PASSWORD\"}" >/dev/null || fail "admin login"
curl -fsSkI "$base/" | grep -qi '^content-security-policy: .*wss://localhost;' || fail "CSP without socket origin"
curl -fsSkI "$base/" | grep -qi '^cross-origin-opener-policy: same-origin' || fail "app without COOP"
curl -fsSk "$base/" | grep -q 'https://localhost/og.jpg' || fail "link preview without full address"
curl -fsSkI "$base/og.jpg" | grep -qi '^content-type: image/jpeg' || fail "link preview image"
curl -fsSkI "$base/" | grep -qi '^cache-control: no-cache' || fail "pages cached across deploys"
curl -fsSkI "$base/map" | grep -qi '^x-frame-options: DENY' || fail "app route headers"
curl -fsSk "$base/login" | grep -q 'content="noindex"' || fail "login page open to search engines"
curl -fsSk "$base/de" | grep -q '<link rel="canonical" href="https://localhost/de"' ||
  fail "German front page not prerendered"
curl -fsSk "$base/sitemap.xml" | grep -q '<loc>https://localhost/guide</loc>' || fail "sitemap"
missing="$(curl -sSki "$base/no/such/page")"
echo "$missing" | grep -q '^HTTP/[0-9.]* 404' || fail "unknown page is no 404"
admin="$(curl -sSk -o /dev/null -w '%{http_code}' "$base/admin")"
[ "$admin" = 404 ] || fail "/admin answers $admin instead of 404"
echo "$missing" | grep -qi '^x-frame-options: DENY' || fail "404 headers"
echo "$missing" | grep -q '<div id="app">' || fail "404 without the app"
target="$(curl -sSk -o /dev/null -w '%{redirect_url}' "$base/de/")"
[ "$target" = "$base/de" ] || fail "trailing slash leads to '$target'"
target="$(curl -sSk -o /dev/null -w '%{redirect_url}' https://www.localhost/de)"
[ "$target" = "$base/de" ] || fail "www leads to '$target'"
curl -fsSkI "$base/" | grep -qi '^strict-transport-security:' || fail "app without HSTS"

# curl times out once the socket stays open; the 101 is what counts.
status="$(curl -sSk --http1.1 --max-time 3 -o /dev/null -w '%{http_code}' \
  -H 'Connection: Upgrade' -H 'Upgrade: websocket' -H 'Sec-WebSocket-Version: 13' \
  -H 'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==' "$base/ws" || true)"
[ "$status" = 101 ] || fail "websocket upgrade returned $status"

migrations="$($compose exec -T postgres psql -U smoke -d smoke -Atc \
  'select count(*) from drizzle.__drizzle_migrations')"
[ "$migrations" -gt 0 ] || fail "no migrations applied"

$compose restart api
$compose up -d --no-build --pull missing --wait --wait-timeout 120
curl -fsSk "$base/api/health" >/dev/null || fail "api after restart"

$compose exec -T postgres pg_dump -U smoke -Fc smoke >"$dump"
$compose exec -T postgres pg_restore --list <"$dump" | grep -q 'TABLE' || fail "backup not readable"

echo "smoke test passed ($migrations migrations)"
