# GameDeck architecture

## Overview

```
                 ┌──────────────────────────────┐
  Browser ──────▶│  Web app (Next.js, :3000)    │──┐
     │           │  pages + /api route handlers │  │
     │           └──────────────────────────────┘  │
     │ iframe (sandboxed, cross-origin)            │   PostgreSQL
     ▼                                             ├──▶ catalog, users, social,
  ┌──────────────────────────────┐                 │    jobs, GitHub cache
  │  Game host (Node, :4100)     │◀── storage/ ────┤
  │  {slug}.play.example.com     │    builds, ROMs │
  └──────────────────────────────┘                 │
                 ▲                                 │
                 │ installs builds                 │
  ┌──────────────┴───────────────┐                 │
  │  Worker (Node)               │─────────────────┘
  │  scheduler + job runner      │──▶ GitHub REST API, codeload, raw
  │  headless Chrome (optional)  │
  └──────────────────────────────┘
```

- The **web app** renders the store, library, community, profile and admin UI. It also exposes a JSON API under `/api` and serves captured screenshots and user uploads from `/media`.
- The **game host** is a small Node HTTP server with no dependency on Next.js. It serves installed builds and emulator pages, each game on its own origin.
- The **worker** handles everything slow or external: GitHub discovery and refresh, build installation, launch checks and screenshot capture. Jobs live in PostgreSQL (`sync_job`), so the web app can queue work, admins can watch it, and several workers can run safely side by side (`FOR UPDATE SKIP LOCKED`).

All three share the code in `src/server/` and read the same environment.

## Security model for hosted games

Hosted games are third-party code, so they are treated as untrusted:

1. **Separate origin.** Games are served from `GAME_HOST_URL_TEMPLATE`, by default `http://{slug}.localhost:4100` and in production `https://{slug}.play.example.com`. A game therefore can never read GameDeck's cookies, call its API as the signed-in user, or touch the app's storage. Because each game gets its own subdomain, games are also isolated from each other.
2. **Sandboxed iframe.** The player embeds games with `sandbox="allow-scripts allow-same-origin allow-pointer-lock allow-forms allow-modals allow-downloads"`. `allow-same-origin` refers to the game's *own* origin, which the game needs for its saves and the offline service worker. It grants nothing on the app origin. Top navigation and popups are not allowed.
3. **Content-Security-Policy on every HTML document** served by the game host:
   - Only the game's own files can load (`script-src 'self' …`, `connect-src 'self' …`).
   - Only the app can frame it (`frame-ancestors <APP_URL>`).
   - Trackers, ad scripts and calls to third-party servers are blocked unless `GAME_HOST_ALLOW_EXTERNAL=true`.
   - The installer warns admins when an entry page references external scripts.
4. **No server-side code execution.** GameDeck never runs `npm install`, a build script or any repository code on the server. HTML5 builds are static files. ROMs run only inside the bundled emulators, in the visitor's browser.
5. **Safe installation:**
   - Downloads come from fixed GitHub hosts at a pinned commit SHA or a specific release asset, with size caps (`MAX_ARCHIVE_MB`, `MAX_BUILD_MB`, 8 MB per ROM).
   - Tar extraction keeps only regular files and folders. It rejects links, absolute paths, `..` and `.git`.
   - ROM headers are validated before a ROM is accepted.
6. **Path safety** on the game host and `/media`: every requested path is normalised and must stay inside its base directory.
7. **Uploads** (avatars, screenshots) are identified by sniffing their bytes rather than trusting the file name or MIME type. They are limited in size and stored with random names.

### The player bridge

The game host injects `__gamedeck/bridge.js` into every HTML document it serves. The bridge talks to the player with `postMessage`, always checking origins:

| Direction | Messages |
| --- | --- |
| game → player | `ready`, `progress`, `loaded`, `error` (uncaught errors and failed asset loads), `capture` result |
| player → game | `status` (handshake), `volume`/`mute`, `visibility` (pause audio when hidden), `capture` request |

Volume works for any game without changes to its code:

- The bridge routes Web Audio through a gain node by patching `BaseAudioContext.destination`.
- It scales `HTMLMediaElement.volume` for `<audio>` and `<video>`.

The bridge captures `window.parent` once at startup, because some games define a global named `parent`.

### Adapters

`src/server/modules/launch/adapters.ts` maps a game's launch config to a runner:

| Adapter | Platforms | Entry |
| --- | --- | --- |
| `html5-static` | web | The repository's own HTML file (default `index.html`, configurable per game, e.g. `v4.final.html`) |
| `unity-webgl` | web | The export's `index.html`. Install unpacks `Build/*.gz` and `*.br` in place (`unpackUnityBuild`) and the game host serves them with the type of the inner extension, without `Content-Encoding`. Launch checks and captures wait longer for the engine to load |
| `nes-jsnes` | NES | Generated emulator page with JSNES; keyboard, gamepad and touch input |
| `gb-wasmboy` | GB / GBC | Generated emulator page with WasmBoy; keyboard, gamepad and touch input |
| `none` | any | No build. The store page explains why and links to the source |

Adding a platform means adding an adapter, a ROM validator and an emulator page. The catalog, player and library need no changes.

## Catalog pipeline

```
discover ──▶ snapshot ──▶ classify ──▶ ingest ──▶ (admin review) ──▶ install ──▶ launch check ──▶ capture
(GitHub search)  (repo, README,   (playable?   (game row,     publish        (pinned SHA)   (headless       (store
                  tree, releases,  which        metadata,     checklist                     Chrome)         screenshots)
                  contributors)    adapter?)    tags, genres)
```

- **`modules/github/client.ts`**: a REST client with ETag caching (`github_cache`), rate-limit tracking, `Retry-After` handling, retries with backoff on 5xx, and a typed `GitHubRateLimitError`. Jobs that hit the limit are rescheduled for when the limit resets.
- **`modules/github/snapshot.ts`** collects everything needed about one repository into a `RepoSnapshot`. The seed catalog is a recorded set of these snapshots (`seed/catalog-snapshot.json`), so seeding needs no network.
- **`modules/github/classify.ts`** decides playability and adapter from the file tree and release assets.
- **`modules/github/license.ts`** identifies a license from the API's SPDX id or the LICENSE text and says whether it allows redistribution. The server only records the result on the repository; it doesn't gate review or publishing, and store pages don't show it. The offline edition uses `detectLicenseFromText` to name the license file included with a game added from a computer.
- **`modules/github/readme.ts`** extracts description, controls, images and links from the README. Badges are dropped and the HTML is sanitised with sanitize-html. The parsing itself is in **`readme-core.ts`**, which takes the sanitizer as a parameter so the offline edition can reuse it with a DOM-based one.
- **`modules/launch/rom.ts`** and **`emulator-page.ts`** hold the ROM checks (iNES header, JSNES mapper support, PAL/Dendy timing, Game Boy header checksum) and the emulator page. They use no Node APIs, so the server installer and the offline edition share them.
- **`modules/metadata/build.ts`** derives title, description, tags, genres and browser compatibility. It never invents ratings, dates or player counts; unknown stays unknown.
- **`modules/catalog/ingest.ts`** upserts the game. Slugs are set once and never change. Fields an admin edited are locked against later syncs (`metadataLocked`). A change of source is tracked as a new `game_version`.
- **`modules/catalog/discovery.ts`** holds the search queries, the incremental cursor and the stale-repository refresh.

### Submissions

Signed-in players suggest repositories at `/submit` (`POST /api/submissions`, `modules/submissions`). A `game_submission` row records who suggested what, with a status: `queued` → `checking` → `in_review`, `approved`, `not_eligible` or `failed`.

- `createSubmission` parses a URL or `owner/repo`, allows 5 submissions a day per user, and short-circuits duplicates: a published game returns a link to it, a game already waiting for review gets an `in_review` row and a review note, and a repeat of the user's own open submission returns that one.
- Otherwise a `process_submission` job runs the normal snapshot → classify → ingest path. Playable repositories wait in `pending_review` like discovered ones, with "Submitted by @user" and the note added to the review notes. Repositories without a playable build end as `not_eligible` with the reason.
- `setGameStatus` in the admin module calls `onGameReviewed`, which moves the game's open submissions to `approved` or `rejected` and notifies each player (notification type `submission`). `/admin/review` lists recent submissions.

## Offline play

- **Game origin:**
  - The game host serves a service worker (`__gamedeck/sw.js`) and an install page (`__gamedeck/install.html`).
  - When a user makes a game available offline on the Downloads page, a hidden iframe on the game's origin downloads every file of that version into a versioned Cache Storage bucket, and reports progress.
  - Removing the game deletes the bucket.
  - Only static HTML5 builds and emulator games qualify, so offline is offered only where it actually works.
- **App origin:** `public/sw.js` caches the app shell, static assets and media, so `/play/<slug>` opens offline for games that were installed. Other pages fall back to `public/offline.html`. This service worker registers only in production builds.

## Data model

All tables are defined in `src/server/db/schema.ts`. Migrations are plain SQL files in `drizzle/`.

| Area | Tables |
| --- | --- |
| Accounts (Better Auth) | `user` (+ username, bio, role, privacy fields, last seen), `session`, `account`, `verification`, `user_settings` |
| Catalog | `repository`, `game` (with generated `search` tsvector and trigram indexes), `game_version`, `game_asset`, `genre`, `tag`, `game_genre`, `game_tag` |
| Library | `library_entry`, `collection`, `collection_game`, `wishlist_entry`, `play_session`, `game_view` |
| Community | `review`, `review_vote`, `discussion`, `reply`, `screenshot`, `moderation_report` |
| Social | `friend_request`, `friendship`, `direct_message`, `activity`, `notification` |
| Platform | `sync_job`, `github_cache`, `app_setting` |

Review and play counts are kept on `game` for fast store queries and updated whenever reviews and sessions change. Deleting an account removes everything owned by that user (cascade): library, sessions, reviews, votes, screenshots, friendships, messages and notifications. Discussion threads and replies stay, so conversations remain readable, and are shown as written by a deleted user. Moderation reports stay too, without the reporter.

## Play sessions

- `POST /api/play/sessions` starts a session and adds the game to the library.
- The player sends a heartbeat every 30 seconds while the tab is visible. Each heartbeat credits at most 90 seconds, so a backgrounded or sleeping tab doesn't inflate playtime.
- `pagehide` ends the session with `sendBeacon`.
- Guests can play without an account. Their sessions are not saved, and the player says so.

## Recommendations

Recommendations are content-based (`modules/recommendations`). A profile of tag and genre weights is built from the user's library (favorites count double), playtime, wishlist, reviews (positive adds weight, negative removes it) and recently viewed games. Games the user owns or dismissed are left out. Each recommendation states its reason, e.g. "Similar to Thwaite" or "Matches your tags: Puzzle, Retro". There is no collaborative filtering and there are no fake signals: guests and new users get a plain mix of featured, most played and best-rated games. The discovery queue walks through recommendations the user hasn't seen or dismissed yet.

## Settings and theming

Settings are stored in `user_settings` for signed-in users and in a `gd_prefs` cookie for guests. They are applied as `data-*` attributes on `<html>` during server rendering, so there is no flash of the wrong theme. Tailwind v4 theme tokens read CSS variables that change with `data-theme`.

## Offline edition

`scripts/build-single-file.ts` turns the approved catalog into `dist/GameDeck.html`, using the app in `singlefile/`: React, the same `globals.css` design tokens and Tailwind. The file contains:

- `#gd-data`: a JSON block with the catalog, screenshots as WebP data URLs, and the emulator notices.
- One `#gd-pkg-<slug>` block per game, and one `#gd-pkg-emulators` block. Each holds base64 gzip of a 4-byte header length, a JSON file index and the file bytes.
- The bundled app.

The emulators are always packed, because people can add ROMs themselves.

The player unpacks a package with `DecompressionStream`. It then opens a sandboxed `srcdoc` frame (scripts allowed, `allow-same-origin` not granted). The frame's boot script asks for the files over `postMessage`, installs its loaders, storage stand-ins and volume bridge, and writes the game's rewritten HTML into the document. Game requests resolve against a virtual base URL, `https://game.gamedeck.invalid/`, which can never reach the network. The file's Content-Security-Policy, which the frame inherits, allows only `blob:` and `data:` resources. Games' `localStorage`, cookies and IndexedDB databases (an in-memory stand-in with stores, indexes, cursors and key ranges, serialized with base64 for binary values; Unity's download cache excluded; about 4 MB at most) are sent back to the app and kept per game under `gamedeck.offline.save.<slug>`. For engines that assume a normal origin, the runtime also makes `new URL(x, "about:srcdoc")` resolve against the game's base and reports Cache Storage as missing.

### Games added in the browser

`#/add` (`singlefile/src/pages/add.tsx`) turns files or a GitHub link into a reviewed draft, then a saved game:

- **`importers.ts`** reads a `.zip` (fflate), a folder (a `webkitdirectory` picker or a drop, read recursively), a single `.html` file or a ROM. It strips a shared root folder and junk (`__MACOSX`, `.git`, `.DS_Store`…), detects Unity WebGL exports with `findUnityBuild` (keeping only the build folder, unpacking `.gz`/`.br` in `unity.ts`, reading the name from the template's `productName`, warning about multithreaded builds and refusing Git LFS pointers and unexported Unity projects), refuses Godot, picks start-page candidates, validates ROMs with `modules/launch/rom.ts`, identifies a license from an included license file, and warns about source that needs a build step and start pages that load files from other websites. A `gamedeck-game.json` in a zip (written by the game's .zip download) restores its details.
- From a GitHub link it calls `api.github.com` without a token: the repository, its branches, the recursive tree of the default branch and `gh-pages` (or the branch and folder in a `/tree/…` link), and releases when a ROM might be in one. The README comes from `raw.githubusercontent.com`. `classifyRepository` decides what's playable, exactly as on the server; licenses aren't checked. Files are downloaded from `raw.githubusercontent.com` at the branch's commit, six at a time, only after the person confirms. Release downloads have no CORS headers, so a ROM that only exists in a release is picked by the person after downloading it from the release page (a copy committed to the repository is used instead when there is one). Git LFS pointers are detected and refused.
- **`usergames.ts`** stores each game (up to 700 MB) in IndexedDB (`gamedeck-offline`): a `games` record (the catalog entry, with cover images as data URLs) and its files in the same package layout as the built-in games, uncompressed, split into 64 MB chunk records (`<id>#<n>`, Blobs, or ArrayBuffers where Blobs can't be stored) plus an index record `{id, chunks, size}`. Chrome refuses one Blob of several hundred MB, and chunks are written one transaction at a time; the game record is written last, and a failed save removes its chunks. On play, the chunks are joined into one buffer that is transferred (not copied) to the player frame; a restart reads them again. `packages.ts` loads `user-…` packages from there. `data.ts` merges added games into the catalog (`setUserGames`) and bumps a version that remounts the pages; the player route isn't remounted, so setting a cover doesn't restart the game. If IndexedDB can't be opened, games are kept in memory and the UI says so.
- The page's CSP allows `connect-src` to `api.github.com` and `raw.githubusercontent.com` for this. The player frame's boot document adds its own `connect-src blob: data:` policy, which survives `document.open()`, so games still can't reach the network.

