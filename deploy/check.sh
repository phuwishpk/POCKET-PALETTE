#!/bin/sh
# Proves the deployment package on this machine: builds the image, starts the game behind Caddy on
# https://localhost:8443, checks what a deployed game must do, and removes everything it made.
# Needs Docker with Compose, and curl. Nothing else: the socket check runs inside the image.
#
#   sh deploy/check.sh
set -eu

cd "$(dirname "$0")/.."
PROJECT="pp-check-$$"
OVERRIDE="$(mktemp -t pp-check.XXXXXX)"
URL="https://localhost:8443"
failed=0

compose() {
  DOMAIN=localhost docker compose -p "$PROJECT" -f deploy/compose.yaml -f "$OVERRIDE" "$@"
}

cleanup() {
  compose down -v --rmi local --remove-orphans >/dev/null 2>&1 || true
  rm -f "$OVERRIDE"
}
trap cleanup EXIT INT TERM

ok() { printf 'ok    %s\n' "$1"; }
bad() { printf 'FAIL  %s\n' "$1"; failed=1; }
check() { if "$@" >/dev/null 2>&1; then ok "$CHECK"; else bad "$CHECK"; fi; }

# The pages, the socket and the health check, once the game answers through the proxy.
answers() {
  i=0
  while [ "$i" -lt 60 ]; do
    [ "$(curl -ks --max-time 3 "$URL/healthz" || true)" = "ok" ] && return 0
    i=$((i + 1))
    sleep 1
  done
  return 1
}

# Port 8443 instead of 443 and 80, so that a web server already on this machine is left alone.
cat > "$OVERRIDE" <<'YAML'
services:
  caddy:
    ports: !override
      - "127.0.0.1:8443:443"
YAML

echo "building the image and starting the game behind the proxy (the first time takes a few minutes)"
if ! compose up -d --build --wait --quiet-pull >/dev/null 2>&1; then
  bad "the image builds and both services start"
  compose logs --tail 20 2>/dev/null || true
  exit 1
fi
ok "the image builds and both services start"

CHECK="the health check answers through the proxy"; check answers

head="$(curl -ksI --max-time 5 "$URL/" || true)"
CHECK="the first page is never served stale (cache-control: no-cache)"
check sh -c 'printf "%s" "$1" | grep -qi "^cache-control:.*no-cache"' _ "$head"
CHECK="the first page carries the content security policy"
check sh -c 'printf "%s" "$1" | grep -qi "^content-security-policy:"' _ "$head"
CHECK="browsers are told to come back over https only (HSTS)"
check sh -c 'printf "%s" "$1" | grep -qi "^strict-transport-security:"' _ "$head"

CHECK="the game does not run as root"
check sh -c '[ "$(DOMAIN=localhost docker compose -p "$1" -f deploy/compose.yaml -f "$2" exec -T game id -u)" != "0" ]' _ "$PROJECT" "$OVERRIDE"

# A device as the proxy sees it: it makes a room, the game restarts, and the same device is given its seat back.
socket() {
  compose run --rm -T --no-deps -v "$PWD/deploy/check-socket.mjs:/app/check-socket.mjs:ro" game node /app/check-socket.mjs "$@"
}
seat="$(socket create 2>/dev/null || true)"
CHECK="a room is made through wss:// behind the proxy"
check sh -c '[ -n "$1" ]' _ "$seat"

if [ -n "$seat" ]; then
  compose restart game >/dev/null 2>&1
  CHECK="the game answers again after a restart"; check answers
  # shellcheck disable=SC2086
  back="$(socket resume $seat 2>/dev/null || true)"
  CHECK="after the restart the same device has its seat in the same room"
  check sh -c '[ "$1" = "same-seat" ]' _ "$back"
fi

if [ "$failed" -eq 0 ]; then echo "every check passed"; else echo "some checks FAILED"; fi
exit "$failed"
