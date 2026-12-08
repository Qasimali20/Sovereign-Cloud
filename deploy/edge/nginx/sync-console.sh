#!/usr/bin/env bash
# Publish the built console to the web root nginx serves for tap.tmcltd.com.
# nginx (user `nginx`) can't read the build under /root, and SELinux is enforcing,
# so the files live in /var/www/tap with the httpd content type. Run after every
# `npm run build`.  Usage:  sudo deploy/edge/nginx/sync-console.sh
set -euo pipefail
ROOT=$(cd "$(dirname "$0")/../../.." && pwd)
SRC="$ROOT/console/dist"
DST=/var/www/tap

[[ -f "$SRC/index.html" ]] || { echo "no build at $SRC — run 'npm run build' in console/ first" >&2; exit 1; }

mkdir -p "$DST"
# --delete so removed/renamed hashed assets don't linger
rsync -a --delete "$SRC/" "$DST/"
chmod -R a+rX "$DST"
# SELinux: give the tree the httpd content type so nginx (httpd_t) may read it.
if command -v restorecon >/dev/null 2>&1; then restorecon -RF "$DST"; fi
echo "published $(find "$DST" -type f | wc -l) files to $DST"
