# Moving the library from Render to the Toyota server

Everything employees have, including accounts, reading progress, notes, loans, uploaded books and the activity log, is in the Render PostgreSQL database. This copies it to the new server and switches employees over.

You need:
- the new server set up with [README.md](README.md) steps 1–7, without step 8 (the migrated database already has administrators);
- the Render database's **External Database URL**, from the Render dashboard → the database → *Connect*. Treat it like a password: don't paste it into chat, email or Git;
- PostgreSQL client tools (`pg_dump`, `pg_restore`) at least as new as the Render database. The new server has them.

## 1. Back up Render now

Do this first, even before the server is ready. Render's free databases expire.

```bash
export RENDER_DATABASE_URL='postgres://…'        # from the dashboard; this shell only
pg_dump "$RENDER_DATABASE_URL" -Fc --no-owner --no-acl -t 'library_*' -f render-library-$(date +%F).dump
unset RENDER_DATABASE_URL
ls -lh render-library-*.dump
```

`-t 'library_*'` copies only the library's tables. If the Render database is shared with the survey app, its tables stay untouched and its owner backs them up separately.

## 2. Choose a moment and tell employees

Pick a quiet time, for example after a shift. Tell employees the library will be read-only for about 30 minutes. Changes made on Render after the final backup in step 3 won't reach the new server.

## 3. Final backup and restore

```bash
# On a machine with the Render URL: the final backup.
pg_dump "$RENDER_DATABASE_URL" -Fc --no-owner --no-acl -t 'library_*' -f render-library-final.dump
scp render-library-final.dump <admin>@<server>:/tmp/

# On the server: load it into the new database, owned by the library's user.
sudo systemctl stop toyota-library
sudo -u postgres pg_restore --no-owner --role=toyota_library -d toyota_library /tmp/render-library-final.dump
```

## 4. Start once, then move book files out of the database

On Render, uploaded books and copied catalogue books are stored inside the database. On the server they belong on disk.

```bash
sudo systemctl start toyota-library          # applies any database changes from newer versions
curl -s http://127.0.0.1:5180/api/health
sudo systemctl stop toyota-library

sudo -u toyota-library bash -c 'set -a; . /etc/toyota-library/library.env; set +a; cd /srv/toyota-library/app && npm run library:move-books'
sudo -u postgres psql -d toyota_library -c 'VACUUM FULL library_books;'

sudo systemctl start toyota-library
```

`library:move-books` moves one book at a time and is safe to stop and run again.

## 5. Check nothing is missing

Run this against both databases. The counts should match.

```sql
SELECT (SELECT count(*) FROM library_users)   AS accounts,
       (SELECT count(*) FROM library_books)   AS books,
       (SELECT count(*) FROM library_reading) AS reading_records,
       (SELECT count(*) FROM library_loans)   AS loans,
       (SELECT count(*) FROM library_audit)   AS activity_entries;
```

- Render: `psql "$RENDER_DATABASE_URL" -c '…'`
- Server: `sudo -u postgres psql -d toyota_library -c '…'`

Then sign in at `https://<server name>` with an existing account. Open a book you were reading, check your progress and notes are there, and open an uploaded book.

## 6. Switch employees over

1. Share the new address (`https://<server name>`) with employees. The library is reachable on the plant network, and through Toyota's VPN elsewhere.
2. On Render, point the old addresses at the new one:
   - The legacy `toyota-reader` static site already forwards to whatever `LIBRARY_REDIRECT_URL` says. Set it to the new address and redeploy.
   - Suspend the `toyota-employee-library` web service, so nobody keeps saving to the old database.
3. Keep the Render database and the final backup until you're sure nothing is missing. Then delete the Render database.

## If something goes wrong

Before step 6 nothing has changed for employees, so resume the Render service and they carry on there. After step 6, restore the new server from its own backups with `restore.sh`. You can also repeat steps 3–5 from the final Render backup.
