#!/usr/bin/env bash
# Back up TAP's platform database: a compressed pg_dump, proven restorable by restoring it into a scratch
# database, then copied off this machine. Run daily by tap-backup.timer.
#
# Settings (environment):
#   TAP_PG_CONTAINER   PostgreSQL container             (default tap-postgres)
#   TAP_BACKUP_DIR     local backup directory            (default ~/tap-backups)
#   TAP_BACKUP_REMOTE  scp/rsync target for an off-host copy, e.g. backup-host:tap-backups (empty: none)
#   TAP_BACKUP_KEEP    local dumps to keep               (default 14)
set -euo pipefail
umask 077

CONTAINER=${TAP_PG_CONTAINER:-tap-postgres}
DIR=${TAP_BACKUP_DIR:-$HOME/tap-backups}
REMOTE=${TAP_BACKUP_REMOTE:-}
KEEP=${TAP_BACKUP_KEEP:-14}
STAMP=$(date -u +%Y%m%dT%H%M%SZ)
FILE="$DIR/tap-$STAMP.dump"
log() { echo "$(date -u +%FT%TZ) backup: $*"; }

mkdir -p "$DIR"
log "dumping database from $CONTAINER"
docker exec "$CONTAINER" pg_dump -U tap -d tap -Fc -Z 6 > "$FILE.partial"
mv "$FILE.partial" "$FILE"

# A dump is only a backup once it restores. Restore into a scratch database and compare row counts.
log "verifying by restoring into a scratch database"
docker exec "$CONTAINER" psql -U tap -d postgres -qc "DROP DATABASE IF EXISTS tap_restore_check" >/dev/null
docker exec "$CONTAINER" psql -U tap -d postgres -qc "CREATE DATABASE tap_restore_check" >/dev/null
docker exec -i "$CONTAINER" pg_restore -U tap -d tap_restore_check --no-owner < "$FILE"
count() { docker exec "$CONTAINER" psql -U tap -d "$1" -tAc \
  "select (select count(*) from organizations)||'/'||(select count(*) from users)||'/'||(select count(*) from resources)"; }
original=$(count tap); restored=$(count tap_restore_check)
docker exec "$CONTAINER" psql -U tap -d postgres -qc "DROP DATABASE tap_restore_check" >/dev/null
[[ $original == "$restored" ]] || { log "FAILED: restored counts $restored differ from live $original"; exit 1; }
log "verified ($restored organisations/users/resources), $(du -h "$FILE" | cut -f1)"

if [[ -n $REMOTE ]]; then
  log "copying off-host to $REMOTE"
  ssh -o BatchMode=yes -o ConnectTimeout=10 "${REMOTE%%:*}" "mkdir -p '${REMOTE#*:}' && chmod 700 '${REMOTE#*:}'"
  scp -q -o BatchMode=yes "$FILE" "$REMOTE/"
fi

# Keep the newest $KEEP local dumps.
ls -1t "$DIR"/tap-*.dump 2>/dev/null | tail -n +$((KEEP + 1)) | xargs -r rm -f --
log "done: $FILE"
