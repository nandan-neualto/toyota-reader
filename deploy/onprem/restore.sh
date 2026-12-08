#!/usr/bin/env bash
# Restores the employee library from a backup made by backup.sh. Run as root:
#   sudo ./restore.sh /var/backups/toyota-library/db/library-2026-12-08-0130.dump
# It stops the library, replaces the database, copies back any missing book files, then starts it again.
set -euo pipefail

dump="${1:?Give the .dump file to restore}"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/toyota-library}"
BOOKS_DIR="${BOOKS_DIR:-/srv/toyota-library/books}"
DATABASE="${DATABASE:-toyota_library}"
OWNER="${OWNER:-toyota_library}"
HEALTH_URL="${HEALTH_URL:-http://127.0.0.1:5180/api/health}"

[ -f "$dump" ] || { echo "No such file: $dump" >&2; exit 1; }
read -r -p "This replaces the library database with $dump. Type RESTORE to continue: " answer
[ "$answer" = "RESTORE" ] || { echo "Cancelled."; exit 1; }

systemctl stop toyota-library
runuser -u postgres -- pg_restore --clean --if-exists --no-owner --role="$OWNER" -d "$DATABASE" < "$dump"
rsync -a "$BACKUP_DIR/books/" "$BOOKS_DIR/"
chown -R toyota-library:toyota-library "$BOOKS_DIR"
systemctl start toyota-library

for attempt in $(seq 1 30); do
  if curl -fsS "$HEALTH_URL" > /dev/null; then
    echo "Restored. Health: $(curl -fsS "$HEALTH_URL")"
    exit 0
  fi
  sleep 2
done
echo "The library did not report healthy. Check: journalctl -u toyota-library -n 100" >&2
exit 1
