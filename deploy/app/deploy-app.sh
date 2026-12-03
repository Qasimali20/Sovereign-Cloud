#!/usr/bin/env bash
# Build and (re)deploy TAP on this host: backend dependencies and migrations, the console build,
# the API service and the Caddy edge, then an end-to-end health check. Safe to re-run; no sudo needed
# once lingering is enabled for the user.
#
#   deploy/app/deploy-app.sh
set -euo pipefail
ROOT=$(cd "$(dirname "$0")/../.." && pwd)
say() { printf '\033[1;32m==>\033[0m %s\n' "$*"; }
die() { printf '\033[1;31mxx\033[0m %s\n' "$*" >&2; exit 1; }

[[ -f $ROOT/backend/.env ]] || die "backend/.env is missing (TAP_DATABASE_URL, TAP_SECRET_KEY, TAP_PUBLIC_BASE_URL, ...)"
[[ $(loginctl show-user "$USER" -p Linger --value 2>/dev/null) == yes ]] || loginctl enable-linger "$USER"

say "Backend: dependencies and database migrations"
cd "$ROOT/backend"
uv sync --frozen --no-dev -q
uv run --no-dev alembic upgrade head

say "Console: production build"
cd "$ROOT/console"
npm ci --no-audit --no-fund --loglevel=error
npm run build >/dev/null

say "API service"
mkdir -p ~/.config/systemd/user
install -m 644 "$ROOT/deploy/app/tap-api.service" ~/.config/systemd/user/tap-api.service
systemctl --user daemon-reload
systemctl --user enable tap-api >/dev/null 2>&1
systemctl --user restart tap-api

say "Operations: nightly verified backup, health check every minute"
install -m 644 "$ROOT"/deploy/ops/tap-{backup,health}.{service,timer} ~/.config/systemd/user/
systemctl --user daemon-reload
systemctl --user enable --now tap-backup.timer tap-health.timer >/dev/null 2>&1

say "Edge (Caddy)"
docker rm -f tap-edge >/dev/null 2>&1 || true
docker run -d --name tap-edge --restart unless-stopped --network host \
  -v "$ROOT/deploy/edge/Caddyfile:/etc/caddy/Caddyfile:ro" \
  -v "$ROOT/console/dist:/srv/console:ro" \
  -v tap-caddy-data:/data \
  caddy:2-alpine >/dev/null

say "Health check"
for _ in $(seq 1 30); do
  curl -fsS -m 2 http://127.0.0.1:5170/healthz >/dev/null 2>&1 && break
  sleep 1
done
curl -fsS -m 2 http://127.0.0.1:5170/healthz >/dev/null || die "API not reachable through the edge"
curl -fsS -m 2 http://127.0.0.1:5170/ | grep -q '<div id="root">' || die "console not served by the edge"
say "TAP is up: $(grep -oP "^TAP_PUBLIC_BASE_URL=\K.*" "$ROOT/backend/.env")"
