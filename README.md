# GameDeck

GameDeck is a game platform for open-source **HTML5, Unity WebGL and retro games** that you can play in the browser. It finds games on GitHub, and an administrator approves each one. Approved builds are installed and served from an isolated, sandboxed origin. Around the games it adds a store, a library, community features, friends and an admin console. The layout takes cues from the classic Steam client, but GameDeck is an independent project with its own branding and has no affiliation with Valve or Steam.

![Store front](docs/screenshots/store.jpg)

To run the online edition on Render, see [docs/RENDER.md](docs/RENDER.md).

## What it plays

| Kind | How it runs | Examples in the seed catalog |
| --- | --- | --- |
| HTML / HTML5 games (JavaScript, TypeScript output, canvas, WebGL, Phaser and similar) | The static build from the repository is served as is in a sandboxed iframe | 2048, Hextris, HexGL, A Dark Room, Elevator Saga, Space Huggers, Radius Raid, T-Rex Runner |
| Unity WebGL exports (Unity 2018 and later: `index.html` with a `Build/` folder) | Served like an HTML5 build. `Build/*.gz` and `*.br` files are unpacked at install, because there is no web server to send them with a `Content-Encoding` header; `.unityweb` files are left for Unity's loader | None in the seed catalog yet; discovered, submitted or added ones work |
| NES homebrew (`.nes`) | Bundled [JSNES](https://github.com/bfirsh/jsnes) emulator | Thwaite, Double Action Blaster Guys, Lunar Limit, Concentration Room |
| Game Boy / Game Boy Color homebrew (`.gb`, `.gbc`) | Bundled [WasmBoy](https://github.com/torch2424/wasmBoy) emulator | µCity, Rebound, Big2Small, Geometrix, CrossConnect, GB Corp. |

These are deliberately **not** supported: Godot exports, Unity projects that haven't been exported for WebGL, Unity builds that use multithreading (they need cross-origin isolation), Flash, native games, and anything that needs a build step, a server process or a package install to run. GameDeck never compiles or runs code from a repository on the server. It serves files that are already playable, and it runs ROMs only inside the bundled emulators. A repository that GameDeck cannot play is listed only if it's licensed and reviewed. Its page then says exactly why it can't be played and links to the source.

The seed catalog has 40 games that were checked by hand: 19 HTML5 games, 7 for the NES and 14 for the Game Boy or Game Boy Color. 38 of them play in the browser. Two are listed as "not playable here" with the reason on their page: Tobu Tobu Girl has no prebuilt ROM in its repository, and RoboRun only runs on PAL/Dendy consoles while JSNES emulates NTSC ones. Each game's license, and any separate terms for its art or music, is recorded in `seed/approved-games.json` and summarized in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

Players can **submit a game** from a GitHub link at `/submit`. GameDeck checks that it has a playable build, and an administrator reviews it before anyone can play it.

There is also an **offline edition**: the store, library and every playable game in one HTML file that opens from disk with no server. People can **add their own games** to it, from their computer or a GitHub link. See [Offline edition (single file)](#offline-edition-single-file).

## Features

- **Store** with a featured carousel and these shelves: trending, recently added, most played, top rated (from real reviews only), free and retro. It also has genre/tag/platform browsing, a discovery queue, recommendations, recently viewed games, wishlist shortcuts and hover previews.
- **Game pages** built from repository metadata: README description, controls, screenshots, releases, contributors, source links and attribution. Ratings, release dates or player counts are never made up. Anything GameDeck doesn't know is shown as unknown or left out.
- **Browser player** with these features:
  - a per-game isolated origin and a strict CSP;
  - loading progress, fullscreen and volume/mute;
  - gamepad detection, touch controls for retro games and a controls sheet;
  - screenshot capture and session/playtime tracking;
  - clear error screens with retry.
- **Library**: collections, favorites, hidden games, playtime, recent sessions and per-game management.
- **Wishlist**: ordering, plus notifications when a game becomes playable or is updated.
- **Downloads/Updates**: makes HTML5 builds available offline with a service worker, but only where that genuinely works. It also shows installed versions and update notices.
- **Accounts** via Better Auth (email and password), with profile, avatar, privacy settings and account deletion.
- **Community**: reviews with helpful votes, discussions with replies, screenshots, reports and moderation.
- **Friends**: requests, presence ("playing X now") and direct messages.
- **Search** with suggestions, full-text search (PostgreSQL `tsvector` + `pg_trgm`), filters and sorting.
- **Settings**: theme, density, reduced motion, link underlines, privacy, notifications and player defaults.
- **Admin console**:
  - a review queue with a publishing checklist;
  - a metadata editor (locks fields against sync), artwork management and sync job controls with logs;
  - moderation reports and platform statistics.
- **Submit a game**: signed-in players suggest a GitHub repository at `/submit` (up to 5 a day). The same build and review checks as discovery apply; players follow progress on the page and get a notification when it's checked, published or turned down. Administrators see who suggested what in the review queue.
- **GitHub discovery**:
  - uses the official REST API with conditional requests (ETag caching) and tracks rate limits;
  - handles retries and backoff, paginates, and runs incremental cursors on a schedule.
  - New repositories wait in `pending_review` until an administrator approves them.

## Requirements

- Node.js 20.9 or newer (developed on Node 22)
- PostgreSQL 14 or newer (developed on 16). The `pg_trgm` extension must be available; it ships with standard PostgreSQL packages and the official Docker image.
- Optional: Chrome or Chromium for automatic launch tests and store screenshot capture. If you don't set `CHROME_EXECUTABLE_PATH`, those jobs report that no browser is available. Everything else still works.
- Optional: a GitHub token. It raises the API limit from 60 to 5,000 requests per hour.

## Quick start (local development)

```bash
# 1. Database. Either use your own PostgreSQL ...
createuser -P gamedeck          # password: gamedeck
createdb -O gamedeck gamedeck
#    ... or start the bundled one:  docker compose up -d db

# 2. Configuration
cp .env.example .env
#    Set BETTER_AUTH_SECRET (e.g. `openssl rand -base64 32`), ADMIN_EMAIL, and optionally
#    GITHUB_TOKEN and CHROME_EXECUTABLE_PATH.

# 3. Install, migrate, seed
npm install
npm run db:migrate
npm run db:seed          # 17 approved games from the recorded catalog snapshot (no network needed)
npm run games:install    # downloads the approved builds/ROMs from GitHub and runs launch checks

# 4. Run everything (web app, game host and worker)
npm run dev
```

Open http://localhost:3000 and register using the address in `ADMIN_EMAIL`. That account becomes an administrator automatically. To promote any existing account instead, run `npm run admin:promote -- you@example.com`.

Games are served from `http://<slug>.localhost:4100`. Chrome, Edge and Firefox resolve `*.localhost` to your machine automatically. Safari does not, so use one of the other browsers for local development, or point `GAME_HOST_URL_TEMPLATE` at a wildcard host you control.

## Processes

GameDeck runs as three processes. `npm run dev` starts all three.

| Process | Command | Port | What it does |
| --- | --- | --- | --- |
| Web app | `npm run dev:web` / `npm start` | 3000 | Next.js App Router UI and API |
| Game host | `npm run game-host` | 4100 | Serves installed builds, each game on its own origin. Injects the player bridge, sets a strict CSP and provides the offline service worker. |
| Worker | `npm run worker` | none | Runs queued jobs (discovery, refresh, install, launch check, screenshot capture) and the sync schedule |

## Scripts

| Script | Purpose |
| --- | --- |
| `npm run dev` | Web app, game host and worker together |
| `npm run build` / `npm start` | Production build and server |
| `npm run db:migrate` | Apply migrations in `drizzle/` |
| `npm run db:generate` | Generate a new migration after changing `src/server/db/schema.ts` |
| `npm run db:seed` | Seed the approved games (idempotent) |
| `npm run db:reset` | Drop everything, migrate and seed (development only) |
| `npm run games:install [-- --no-capture]` | Run queued install, launch-check and capture jobs inline, without the worker |
| `npm run catalog:sync -- discover \| refresh \| repo owner/name [--limit N]` | Run a GitHub sync inline |
| `npm run admin:promote -- email` | Make an account an administrator |
| `npm run typecheck` | TypeScript check |
| `npm test` | Unit and integration tests (Vitest) |
| `npm run test:e2e` | Browser tests (Playwright, desktop and mobile) |
| `npm run single-file [-- --out path] [-- --only slug,slug]` | Build the offline edition, `dist/GameDeck.html` |
| `npm run single-file:hosted [-- --out path]` | Build the online edition for GitHub Pages: same file, but games may load scripts and images over https (gn-math games need this) |

## Tests

```bash
# Unit + integration (needs a separate, disposable database; it is reset on every run)
createdb -O gamedeck gamedeck_test
DATABASE_URL_TEST=postgresql://gamedeck:gamedeck@localhost:5432/gamedeck_test npm test

# End-to-end. Needs a seeded dev database with installed builds (see Quick start).
# It starts or reuses the web app and game host.
CHROME_EXECUTABLE_PATH=/path/to/chrome npm run test:e2e     # or: npx playwright install chromium
```

- **Unit tests** cover license detection, README parsing, repository classification, metadata derivation and the GitHub client (caching, rate limits, retries).
- **Integration tests** cover ingest, publishing rules, search, library, wishlist, sessions, reviews, discussions, friends, DMs, recommendations and account deletion.
- **End-to-end tests** cover:
  - store browsing and search, and playing HTML5, NES and GBC games;
  - submitting a game from GitHub (`submit.spec.ts`);
  - the offline edition, including adding games from a .zip, a folder, a ROM and a (mocked) GitHub link (`single-file*.spec.ts`);
  - accounts, library, wishlist and settings;
  - community (reviews, votes, discussions, reports) and friends/DMs;
  - the admin console, plus a mobile pass.

## How games get in: discovery and review

1. **Discovery.** The worker searches GitHub for HTML5 and retro-homebrew topics (see `DISCOVERY_QUERIES` in `src/server/modules/catalog/discovery.ts`, plus `GITHUB_EXTRA_QUERIES`). It also refreshes known repositories, using ETag-conditional requests so that unchanged data doesn't count against the rate limit.
2. **Classification.** Each repository's file tree (default branch and `gh-pages`) is inspected for a Unity WebGL export (`Build/<name>.loader.js` or `Build/UnityLoader.js` next to an `index.html`), a playable static `index.html`, or a `.nes`/`.gb`/`.gbc` ROM in the tree or in release assets. Unity projects without an export, Godot, Flash and build-only projects are marked unsupported, with the reason recorded. Discovery also searches the `unity-webgl` topic.
3. **Review.** A repository with a playable build goes to `pending_review`. An administrator checks the publishing checklist in `/admin/review` and publishes. GameDeck enforces the checklist: attribution recorded, build installed with a passing launch check, and title plus description present. Overriding it requires an explicit force. GameDeck records each repository's license when it syncs, but doesn't use it to decide anything or show it on store pages.
4. **Install.** Builds are downloaded at a pinned commit, from the codeload tarball, a raw file or a release asset. Tar extraction keeps only regular files and folders. It refuses links, absolute paths, `..` and `.git` folders, and stops at a size cap. ROMs are validated: iNES header for NES, and header checksum and CGB flag for Game Boy. Each install is stored as a versioned `game_version`.
5. **Launch check and capture.** Headless Chrome loads the build on its isolated origin and waits for the player bridge to report that it loaded. It then captures store screenshots, credited as "Captured by GameDeck from the hosted build of …".

Players' submissions (`/submit`) go through the same steps: a `process_submission` job fetches the repository, then classification decides whether it waits for review (`in_review`), is already published (`approved`) or can't be added (`not_eligible`, when there's no playable build). Reviewing the game in `/admin/review` updates the submission and notifies the player.

### Adding gn-math games

`seed/gn-math-games.json` lists the games from [gn-math/html](https://github.com/gn-math/html) and their cover art from [gn-math/covers](https://github.com/gn-math/covers). `npm run db:seed` imports them as part of the main catalog. To import the list on its own:

```shell
npm run games:import-gnmirror   # or: npm run games:import-gnmirror -- --limit 20
npm run games:install
```

Each game is one HTML page. The installer downloads only that page and serves it as `index.html`. The pages load their scripts and assets from jsDelivr, so set `GAME_HOST_ALLOW_EXTERNAL=true` for the game host or the games will not start. On Render this is the default (see [docs/RENDER.md](docs/RENDER.md#updating-an-existing-deployment)); an existing Render database gets the gn-math games on the next deploy.

### Web ports from the webportlist catalog

`seed/webport-games.json` lists web ports from [webportlist/catalog](https://github.com/webportlist/catalog) that the site can host as links. The list was made by probing each catalog entry's link and keeping pages that answer with an HTML page and allow framing:

- entries with a live page of their own (GitHub Pages, Cloudflare Pages and similar) use that page;
- entries that only have a GitHub repository or folder use [raw.githack.com](https://raw.githack.com), which serves the files straight from GitHub, at `index.html` of the repository or folder.

The single-file build shows these games in the store; Play loads the page in the player frame and offers an "Open in new tab" link. They are not packed into the file. Each entry's `cover` points to a small WebP image in `seed/webport-covers/`. Covers come from the page's own share image or icon when it has one, otherwise from a screenshot of the game page; the last few were drawn for GameDeck. To refresh the list, probe the catalog again and update `seed/webport-games.json`.

### Adding games to the seed catalog

`seed/approved-games.json` lists the hand-checked games. Each entry names the repository, the build (a branch and folder for HTML5, a release asset or repository path for a ROM), the genres, tags and controls, and a `licenseNote` for anything the license file doesn't cover, such as separately licensed music. `title` overrides the name GameDeck would derive from the repository; `basePath` serves a build made for a GitHub Pages project site (`/<repo>/`) at the root; `unsupportedReason` lists a game that can't run here, with the reason. Repository fields come from `seed/github-api-capture.json` and the clones in `.cache/seed-repos` (`npx tsx scripts/build-seed-snapshot.ts`), so seeding never needs the GitHub API. Then run `npm run db:seed`, `npm run games:install`, and `npx tsx scripts/recapture.ts <slug>` to take a game's screenshots again.

## Configuration

Every variable is documented in [`.env.example`](.env.example). The ones you will most likely change:

| Variable | Notes |
| --- | --- |
| `DATABASE_URL` | PostgreSQL connection string |
| `APP_URL`, `BETTER_AUTH_URL` | Public URL of the web app |
| `BETTER_AUTH_SECRET` | Long random string |
| `GAME_HOST_URL_TEMPLATE` | `{slug}` becomes the game slug. Use a wildcard host in production, e.g. `https://{slug}.play.example.com` |
| `GAME_HOST_ALLOW_EXTERNAL` | `false` (default) blocks third-party scripts and connections from hosted games |
| `STORAGE_DIR` | Installed builds, ROMs, captures and uploads |
| `GITHUB_TOKEN` | Optional. A fine-grained token with public read-only access is enough |
| `SYNC_*` | Discovery and refresh schedule |
| `CHROME_EXECUTABLE_PATH` | Enables launch checks and screenshot capture |
| `ADMIN_EMAIL` | This account is promoted to administrator when it registers |

## Project layout

```
src/app/                 Next.js routes (pages + /api route handlers)
src/components/          UI (nav, store, game, player, library, social, community, admin)
src/server/db/           Drizzle schema and connection
src/server/modules/      Domain logic: github, catalog, metadata, launch, library, play,
                         social, community, recommendations, notifications, settings, admin
src/server/jobs/         Postgres-backed job queue and handlers
src/worker/              Worker process (scheduler + job runner)
src/game-host/           Game host server, player bridge, emulator pages, offline service worker
drizzle/                 SQL migrations
seed/                    Curated game list and recorded GitHub metadata snapshot
scripts/                 CLI scripts (migrate, seed, sync, install, promote)
tests/                   unit/, integration/, e2e/
singlefile/              The offline edition: React app, game runtime and HTML template
docs/                    Architecture and deployment guides
```

## Offline edition (single file)

`npm run single-file` builds `dist/GameDeck.html`, one self-contained file (about 38 MB with the seed catalog). It holds the store, game pages, library, wishlist, discovery queue, profile, settings and every installed game, with the NES and Game Boy emulators. Open it in Chrome, Edge, Firefox or Safari straight from disk: no server, account or internet connection is needed.

- **What it needs:** a database with approved games and installed builds (`npm run db:seed && npm run games:install`), plus `ffmpeg` for audio re-encoding.
- **How games are packed:** for each game, the builder follows references from the start page and keeps one copy of each audio track and font. It leaves out sources, tools and promo art. Long music is re-encoded to 96 kbps MP3 only where that saves space, and FLAC/WAV files over 48 KB are converted to MP3. Each package is gzipped and embedded as base64. Each game's page lists what changed, and links to the exact source of the build.
- **How games run:** each game runs in a sandboxed frame with an opaque origin. A small runtime (`singlefile/src/runtime/boot.js`) serves the game's files from memory by patching `fetch`, `XMLHttpRequest`, `Worker`, `Audio` and the URL setters of media, script, image and link elements. It also rewrites the static references in the game's HTML and CSS. Each game gets its own `localStorage`, `sessionStorage`, cookies and a small in-memory IndexedDB, and GameDeck saves the game's storage between sessions. The file's Content-Security-Policy blocks every connection to other websites; the player shows what was blocked.
- **Adding games** (`#/add`): people can add their own games without rebuilding the file.
  - *From their computer:* a game's folder or `.zip` with an `index.html`, a Unity WebGL export, a single `.html` file, or a `.nes`, `.gb` or `.gbc` ROM. ROMs get the same checks as on the server (header, checksum, a mapper JSNES supports, not PAL/Dendy-only). Unity builds' `.gz` files are unpacked with fflate and `.br` files with the browser's Brotli support or a bundled pure-JS decoder. A Unity project without an export, and Godot, are refused with the reason; source that needs a build step, or a start page that loads files from other websites, gets a warning. The person says whether they made the game or have the right to use it, and that is shown on its page.
  - *From a GitHub link:* the file calls the GitHub API (3 to 6 of the 60 unauthenticated requests an hour), runs the same build classification as the server (`src/server/modules/github/{classify,readme-core}.ts`), shows what it found, and only then downloads the build from `raw.githubusercontent.com` at the exact commit. README text is sanitized and up to three README screenshots are kept. GitHub doesn't let web pages download release files, so for a ROM that's only in a release the person downloads it from the release page and picks the file; the repository's details are kept.
  - Added games can be up to 700 MB. They are stored in the browser's IndexedDB (database `gamedeck-offline`), never in the file, in 64 MB chunks (browsers refuse single values that large). The player hands an added game's data to its frame instead of copying it. Private windows usually allow much less storage. They play like the built-in games, can be edited, given a cover from an in-game screenshot, downloaded as a `.zip` (with a `gamedeck-game.json` that restores their details when added again elsewhere) and removed. If the browser blocks IndexedDB, they're kept in memory for the session and the page says so.
- **Unity in the player:** besides serving files from memory, the runtime gives games what Unity's loader expects on an opaque origin: `new URL(x, document.URL)` resolves against the game's base instead of `about:srcdoc`, Cache Storage reports itself as missing (so Unity skips its download cache), files carry `Content-Length`, and the IndexedDB stand-in supports indexes, cursors and key ranges (Emscripten's IDBFS, which Unity uses for PlayerPrefs and save files).
- **What it keeps:** library, play time, wishlist, reviews (private notes), profile, settings and game saves, all in that browser's `localStorage`. A game's saves include its localStorage, cookies and IndexedDB databases (up to about 4 MB; Unity's download cache isn't kept). Settings can export, import and delete them. Added games are separate (IndexedDB) and aren't part of the export.
- **Network:** the page may connect only to `api.github.com` and `raw.githubusercontent.com`, and only does when someone adds a game from a link. Games can't: the player frame sets its own `connect-src blob: data:`. The GitHub Pages site (<https://iordbeerus.github.io/GameDeck/>) is the root `index.html` built with `npm run single-file:hosted -- --out index.html`. That build lets games load https scripts and files, so the gn-math games run from jsDelivr.
- **What it leaves out:** accounts, friends, messages, shared community features, notifications, automatic GitHub discovery and the admin console, which all need the server. The file's About page says so.
- **Tests:** `tests/e2e/single-file.spec.ts`, `single-file-add.spec.ts` and `single-file.mobile.spec.ts` open the built file from disk; GitHub is mocked. They skip themselves when it hasn't been built.

## Further documentation

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): how the pieces fit together, the security model and the data model
- [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md): production build, DNS and TLS for the game host, process management and backups
- [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md): emulator licenses and the seed games' sources

## A note on the stack

The brief suggested "Next.js, React, TypeScript, Tailwind, PostgreSQL, **such as** Prisma". GameDeck uses **Drizzle ORM** instead of Prisma, for three reasons:

- Drizzle doesn't download a native query engine at install time.
- It supports the PostgreSQL features the catalog depends on (generated `tsvector` columns, trigram indexes, `FOR UPDATE SKIP LOCKED` for the job queue) without raw-SQL workarounds.
- Its migrations are plain SQL files in `drizzle/`.

Every entity in the brief exists in `src/server/db/schema.ts`.

## License and attribution

GameDeck's own code is yours to license as you see fit. Each hosted game remains the work of its developers; its store page shows attribution and a link to the source repository. GameDeck doesn't check or show games' licenses, so whoever runs a GameDeck site decides what it hosts. The bundled emulators are open-source programs. See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
