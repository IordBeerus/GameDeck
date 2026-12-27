# Deploying GameDeck

GameDeck needs:

- PostgreSQL;
- three Node processes (web app, game host, worker) that share one storage directory;
- two public hostnames: one for the app, plus a **wildcard** hostname for games.

## 1. Plan hostnames, DNS and TLS

| Purpose | Example | DNS |
| --- | --- | --- |
| Web app | `https://gamedeck.example.com` | `A`/`AAAA` record pointing at your server |
| Game host | `https://{slug}.play.example.com` | wildcard `*.play.example.com` pointing at your server |

Use a different registrable domain for the game host if you can, for example `example-games.net` rather than a subdomain of the app's domain. Either works, because GameDeck's cookies are host-only, but a separate domain also keeps games away from any cookies you set on the parent domain in the future.

Both hostnames need HTTPS:

- Browsers block an `http:` game frame inside an `https:` app.
- The offline service workers only run on secure origins.

The wildcard needs a **wildcard certificate**, which Let's Encrypt issues only through a DNS-01 challenge (certbot DNS plugins, Caddy with a DNS provider module, or your CDN's certificates).

Each game gets its own subdomain, so games can't read each other's storage. A path-based template (`https://play.example.com/{slug}`) also works, but every game then shares one origin, which is weaker isolation. Avoid it unless wildcard DNS isn't possible.

## 2. Server requirements

- Node.js 20.9 or newer, and PostgreSQL 14 or newer with `pg_trgm` available (the `postgresql-contrib` package on Debian/Ubuntu; included in the official Docker image).
- Optional: Chromium or Chrome for launch checks and screenshot capture. On Debian/Ubuntu, `apt install chromium`, then set `CHROME_EXECUTABLE_PATH=/usr/bin/chromium`. Without it, admins must approve builds without an automatic launch test, and games show generated covers until artwork is added.
- Disk: allow about 50–200 MB per HTML5 game build. ROMs are tiny.

## 3. Configure

Create `/etc/gamedeck.env`, or a `.env` file in the app directory:

```bash
NODE_ENV=production
DATABASE_URL=postgresql://gamedeck:<password>@localhost:5432/gamedeck
APP_URL=https://gamedeck.example.com
BETTER_AUTH_URL=https://gamedeck.example.com
BETTER_AUTH_SECRET=<openssl rand -base64 32>
GAME_HOST_URL_TEMPLATE=https://{slug}.play.example.com
GAME_HOST_PORT=4100
GAME_HOST_ALLOW_EXTERNAL=false
STORAGE_DIR=/var/lib/gamedeck          # absolute path, shared by all three processes
GITHUB_TOKEN=<fine-grained token, public repositories read-only>
CHROME_EXECUTABLE_PATH=/usr/bin/chromium
ADMIN_EMAIL=you@example.com
```

`.env.example` documents every variable.

## 4. Build and migrate

```bash
git clone <your repo> /opt/gamedeck && cd /opt/gamedeck
npm ci
npm run build
npm run db:migrate
npm run db:seed            # optional: the 17 curated games
npm run games:install      # optional: install their builds now (the worker would do it too)
```

`npm ci` installs dev dependencies too. They are needed because the game host, worker and scripts run TypeScript directly with `tsx`. If you need a slimmer runtime image, see "Containers" below.

## 5. Run the three processes

| Process | Command (from `/opt/gamedeck`) | Listens on |
| --- | --- | --- |
| Web app | `npm start` (`next start -p 3000`) | 3000 |
| Game host | `npm run game-host` | `GAME_HOST_PORT` (4100) |
| Worker | `npm run worker` | none |

Example systemd unit (repeat for `gamedeck-host` and `gamedeck-worker`, changing `ExecStart`):

```ini
# /etc/systemd/system/gamedeck-web.service
[Unit]
Description=GameDeck web app
After=network.target postgresql.service

[Service]
WorkingDirectory=/opt/gamedeck
EnvironmentFile=/etc/gamedeck.env
ExecStart=/usr/bin/npm start
Restart=always
User=gamedeck
# The worker launches Chromium. Give it a writable home: Environment=HOME=/var/lib/gamedeck

[Install]
WantedBy=multi-user.target
```

```bash
sudo useradd --system --home /var/lib/gamedeck gamedeck
sudo mkdir -p /var/lib/gamedeck && sudo chown gamedeck: /var/lib/gamedeck
sudo systemctl enable --now gamedeck-web gamedeck-host gamedeck-worker
```

**Standalone output.** `next build` also emits a self-contained server in `.next/standalone` (`output: "standalone"`). To run the web app from it:

```bash
cp -r public .next/standalone/ && cp -r .next/static .next/standalone/.next/
cd .next/standalone && PORT=3000 node server.js
```

Set `STORAGE_DIR` to an absolute path in this mode. The game host and worker still run from the full checkout.

You can run several workers: jobs are claimed with `FOR UPDATE SKIP LOCKED`. Run a single game host per storage volume, or several behind a load balancer if they share the volume read-only.

## 6. Reverse proxy

The proxy must pass the original `Host` header to the game host, which uses it to work out which game is being requested. The proxy must **not** add `X-Frame-Options` or a CSP to game responses: the game host sends its own CSP, whose `frame-ancestors` allows only `APP_URL`.

nginx example:

```nginx
# App
server {
  listen 443 ssl http2;
  server_name gamedeck.example.com;
  ssl_certificate     /etc/letsencrypt/live/gamedeck.example.com/fullchain.pem;
  ssl_certificate_key /etc/letsencrypt/live/gamedeck.example.com/privkey.pem;
  client_max_body_size 8m;             # screenshot uploads are capped at 6 MB, avatars at 2 MB

  location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto https;
  }
}

# Games (wildcard)
server {
  listen 443 ssl http2;
  server_name *.play.example.com;
  ssl_certificate     /etc/letsencrypt/live/play.example.com/fullchain.pem;   # wildcard cert
  ssl_certificate_key /etc/letsencrypt/live/play.example.com/privkey.pem;

  location / {
    proxy_pass http://127.0.0.1:4100;
    proxy_set_header Host $host;
  }
}
```

Caddy equivalent:

```
gamedeck.example.com {
  reverse_proxy 127.0.0.1:3000
}
*.play.example.com {
  tls {
    dns <your-dns-provider> <credentials>
  }
  reverse_proxy 127.0.0.1:4100
}
```

## 7. First run checklist

1. Open the app and register with `ADMIN_EMAIL` to become an administrator. Alternatively, run `npm run admin:promote -- email` for an existing account.
2. Go to `/admin/jobs`. Confirm that the worker shows a recent heartbeat, and press **Check** under GitHub API to see the authenticated quota (5,000 core requests per hour).
3. Open a seeded game and press **Play** to confirm the game frame loads from `https://<slug>.play.example.com`.
4. On `/admin/jobs`, press **Discover** and watch new candidates arrive in `/admin/review`.
5. Optionally, change the discovery and refresh intervals, or turn the schedule off, under **Save schedule** on the same page. These start out from the `SYNC_*` variables.

## 8. Backups and upgrades

- **Back up** PostgreSQL (`pg_dump`) and `STORAGE_DIR`, which holds user uploads and captures. Installed builds can be downloaded again by re-running the install jobs, so backing them up is optional.
- **Upgrade** with these steps, in this order: `git pull`, `npm ci`, `npm run build`, `npm run db:migrate`, then restart the three services. Migrations are additive SQL files in `drizzle/`.

## 9. Containers

GameDeck has no official image yet. A container deployment needs:

- **One image** built from the repository: `node:22-bookworm-slim`, plus `chromium` if you want captures, then `npm ci` and `npm run build`.
- **Three services from that image**, with commands `npm start`, `npm run game-host` and `npm run worker`.
- **A shared volume** mounted at `STORAGE_DIR` in all three.
- **The environment** from step 3, and the reverse-proxy rules from step 6.

Run `npm run db:migrate` as a one-off task before starting a new version. For local development, `docker-compose.yml` in the repository starts only PostgreSQL.

## 10. Security checklist

- [ ] `BETTER_AUTH_SECRET` is long, random and kept secret.
- [ ] The game host is on its own wildcard hostname (ideally its own domain), served over HTTPS.
- [ ] `GAME_HOST_ALLOW_EXTERNAL=false`, unless you have reviewed every game that needs a third-party connection.
- [ ] The GitHub token is fine-grained and read-only for public repositories.
- [ ] The proxy forwards `Host` to the game host and adds no framing headers there.
- [ ] The database and storage are backed up.
- [ ] Only trusted people have the `admin` role. Admins approve licenses and can force-publish.
