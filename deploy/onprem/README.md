# Running the employee library on a Toyota server

This guide installs the employee library on one on-premise server, such as the Dell PowerEdge T160 or HPE ProLiant ML30 Gen11 from the hardware requirements, running **Ubuntu Server 24.04 LTS**. Windows Server notes are at the end.

What runs on the server:

| Part | What it does |
|---|---|
| Node.js 24 | The library itself (`server/library-server.mjs`), listening on `127.0.0.1:5180` |
| PostgreSQL 16 | Accounts, reading records, loans, the catalogue and the activity log |
| A folder on disk | Book files (`/srv/toyota-library/books`) |
| Caddy | HTTPS for employees, forwarding to the library |

Moving from Render? Do this guide first, then follow [migrate-from-render.md](migrate-from-render.md).

## 1. Prepare the server

```bash
sudo apt update && sudo apt upgrade -y
sudo apt install -y git rsync curl postgresql

# Node.js 24
curl -fsSL https://deb.nodesource.com/setup_24.x | sudo -E bash -
sudo apt install -y nodejs
node --version   # v24.x

# Caddy (official package repository: https://caddyserver.com/docs/install#debian-ubuntu-raspbian)
sudo apt install -y debian-keyring debian-archive-keyring apt-transport-https
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | sudo gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' | sudo tee /etc/apt/sources.list.d/caddy-stable.list
sudo apt update && sudo apt install -y caddy
```

If the plant network reaches the internet through a proxy, set `HTTPS_PROXY` for `apt`, `curl` and `npm` first.

## 2. Create the database and the service account

```bash
# A long random password for the database user; keep it for the settings file.
sudo -u postgres psql -c "CREATE USER toyota_library WITH PASSWORD 'REPLACE-WITH-A-LONG-RANDOM-PASSWORD';"
sudo -u postgres psql -c "CREATE DATABASE toyota_library OWNER toyota_library;"

sudo useradd --system --home /srv/toyota-library --shell /usr/sbin/nologin toyota-library
sudo mkdir -p /srv/toyota-library/books /etc/toyota-library
sudo chown -R toyota-library:toyota-library /srv/toyota-library
```

## 3. Install the library

```bash
sudo -u toyota-library git clone https://github.com/nandan-neualto/toyota-reader.git /srv/toyota-library/app
cd /srv/toyota-library/app
sudo -u toyota-library npm ci --include=dev
sudo -u toyota-library npm run build:render
```

## 4. Settings

```bash
sudo cp deploy/onprem/library.env.example /etc/toyota-library/library.env
sudo nano /etc/toyota-library/library.env     # set DATABASE_URL's password, and the first administrator for a fresh install
sudo chown root:toyota-library /etc/toyota-library/library.env
sudo chmod 640 /etc/toyota-library/library.env
```

Every setting is explained in the file. The important ones are:
- `DATABASE_URL`: the database from step 2.
- `LIBRARY_BOOKS_DIR`: where book files are kept.
- `LIBRARY_TRUST_PROXY=1`: sign-in throttling works per employee behind Caddy.
- The storage budgets.

## 5. Start the library

```bash
sudo cp deploy/onprem/toyota-library.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now toyota-library
curl -s http://127.0.0.1:5180/api/health     # {"ok":true,"storage":"postgres","files":"disk",...}
journalctl -u toyota-library -n 50            # logs
```

## 6. HTTPS for employees

The library's sign-in cookie only works over HTTPS, so employees always reach it through Caddy.

1. Ask Toyota IT for a name on the plant network (for example `library.<plant domain>`) pointing at this server. Ideally ask for a certificate for that name too.
2. `sudo cp deploy/onprem/Caddyfile.example /etc/caddy/Caddyfile`, put in the name, and choose the certificate option inside it. Then run `sudo systemctl reload caddy`.
3. Open `https://<name>` from an employee's device. If you used Caddy's own certificate (`tls internal`), install its root certificate on employee devices first. The Caddyfile says where it is.

## 7. Firewall

```bash
sudo ufw allow from <plant network, e.g. 10.0.0.0/8> to any port 443 proto tcp
sudo ufw allow from <IT admin network> to any port 22 proto tcp
sudo ufw enable
```

The server needs outbound HTTPS (port 443) to `gutenberg.pglaf.org` and `www.gutenberg.org`. It copies the built-in public-domain books from there, once each. With `LIBRARY_PREFETCH_BOOKS=all` it copies the whole catalogue (about 1–1.5 GB) in the background over a few hours. After that it doesn't need the internet. If outbound access can't stay open, open it until `/api/health` shows `catalogue.copied` equal to `catalogue.total`, then close it.

The library is reachable only from the plant network. For employees working elsewhere, Toyota's VPN gives access.

## 8. First sign-in (fresh install only)

Sign in with `LIBRARY_ADMIN_ID` and `LIBRARY_ADMIN_PIN` from the settings file. Change the PIN from the account menu. Then delete those two lines from `/etc/toyota-library/library.env` and run `sudo systemctl restart toyota-library`. Add employees from **Manage library → Employees**, one at a time or from a CSV file.

## 9. Backups

```bash
sudo chmod +x deploy/onprem/backup.sh deploy/onprem/restore.sh
echo '30 1 * * * root /srv/toyota-library/app/deploy/onprem/backup.sh >> /var/log/toyota-library-backup.log 2>&1' | sudo tee /etc/cron.d/toyota-library-backup
sudo /srv/toyota-library/app/deploy/onprem/backup.sh     # run one now
```

Each night this saves the database to `/var/backups/toyota-library/db/` and keeps 14 days. It also mirrors the book files to `/var/backups/toyota-library/books/`. Set `OFFSITE=/mnt/nas/toyota-library` in the cron line to keep a second copy away from this disk.

**Try a restore before going live, and then once a quarter:** `sudo deploy/onprem/restore.sh /var/backups/toyota-library/db/<latest>.dump`. It asks for confirmation, replaces the database, copies back missing book files and checks the library is healthy.

## 10. Updates

```bash
sudo /srv/toyota-library/app/deploy/onprem/backup.sh
cd /srv/toyota-library/app
sudo -u toyota-library git pull
sudo -u toyota-library npm ci --include=dev
sudo -u toyota-library npm run build:render
sudo systemctl restart toyota-library
curl -s http://127.0.0.1:5180/api/health
```

Database changes are applied automatically when the library starts.

## 11. Checking it is healthy

- `https://<name>/api/health` returns:
  - `ok: true`
  - `files: "disk"`
  - `uploadsMb`: space used by uploaded books
  - `catalogue: { copied, total, storedMb }`: copies of the built-in books
- Point Toyota's monitoring at that address, or add a cron job that alerts when `curl -fsS` fails.
- Logs: `journalctl -u toyota-library`. Backup log: `/var/log/toyota-library-backup.log`.

## Windows Server instead

The same parts work on Windows Server 2022:
- **Software:** install Node.js 24 (MSI), PostgreSQL 16 (EDB installer) and Caddy for Windows.
- **Running the library:** run it as a service with [NSSM](https://nssm.cc/): `nssm install ToyotaLibrary "C:\Program Files\nodejs\node.exe" server\library-server.mjs`, with the app folder as the startup directory. Put the settings from `library.env.example` under *Environment* (for example `LIBRARY_BOOKS_DIR=D:\toyota-library\books`).
- **Backups:** use Task Scheduler running `pg_dump -Fc` nightly, and `robocopy D:\toyota-library\books <backup folder> /E` for the book files.
