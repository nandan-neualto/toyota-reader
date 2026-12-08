#!/usr/bin/env bash
# Nightly backup of the employee library: the PostgreSQL database and the book files.
# Run as root, for example from /etc/cron.d/toyota-library-backup:
#   30 1 * * * root /srv/toyota-library/app/deploy/onprem/backup.sh >> /var/log/toyota-library-backup.log 2>&1
# Settings (all optional): BACKUP_DIR, BOOKS_DIR, DATABASE, KEEP_DAYS, OFFSITE (a second disk or NAS folder).
set -euo pipefail

BACKUP_DIR="${BACKUP_DIR:-/var/backups/toyota-library}"
BOOKS_DIR="${BOOKS_DIR:-/srv/toyota-library/books}"
DATABASE="${DATABASE:-toyota_library}"
KEEP_DAYS="${KEEP_DAYS:-14}"
stamp="$(date +%F-%H%M)"

mkdir -p "$BACKUP_DIR/db" "$BACKUP_DIR/books"
chmod 700 "$BACKUP_DIR"

# The database: accounts, reading records, loans, the catalogue and the activity log.
dump="$BACKUP_DIR/db/library-$stamp.dump"
runuser -u postgres -- pg_dump -Fc "$DATABASE" > "$dump.part"
mv "$dump.part" "$dump"

# Book files are named by their content and never rewritten, so a mirror that only adds files is enough.
# Files of deleted books are kept, so an older database backup still finds its books.
rsync -a "$BOOKS_DIR/" "$BACKUP_DIR/books/"

# Keep two weeks of database backups.
find "$BACKUP_DIR/db" -name 'library-*.dump' -mtime +"$KEEP_DAYS" -delete

# A second copy away from this disk.
if [ -n "${OFFSITE:-}" ]; then
  rsync -a "$BACKUP_DIR/" "$OFFSITE/"
fi

echo "$(date -Is) backup complete: $dump ($(du -h "$dump" | cut -f1)), books $(du -sh "$BACKUP_DIR/books" | cut -f1)"
