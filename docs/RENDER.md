# GameDeck on Render (free plan)

[Deploy to Render](https://render.com/deploy?repo=https://github.com/IordBeerus/GameDeck)

`render.yaml` creates three things: the `gamedeck` web service (website, game server and worker),
the `gamedeck-games` web service (a second web address for games) and a PostgreSQL database.

## Steps

1. Sign in to Render, open the link above and approve access to the repository.
2. When asked, set `ADMIN_EMAIL` to your email address. `GITHUB_TOKEN` is optional.
3. Apply the blueprint and wait for both services to be live.
4. Open the `gamedeck` address and register with that email to become the administrator.
   Register straight away: whoever signs up with that address first gets admin rights.

## What the free plan doesn't keep

Limits are Render's and can change: <https://render.com/docs/free>.

- Both services sleep when idle, so the first visit or first game afterwards is slow. Reload if a game doesn't appear.
- Files are wiped on every restart. Installed games are downloaded again automatically;
  **uploaded screenshots and avatars are lost**.
- The free database expires 30 days after creation. **Accounts, reviews and libraries go with it**
  unless you upgrade it first.

## Differences from a full installation

- All games share one web address, so they are separated from your account but not from each other.
- Offline installs are unavailable.
- No headless browser: store screenshots aren't captured and builds aren't launch-tested.

To update after pushing changes, press **Manual Deploy** on `gamedeck` in Render.

## Updating an existing deployment

Render does not change an existing service when `render.yaml` changes in git. The app now
handles both things on the next deploy:

- **External scripts for games:** `scripts/render/start.ts` sets `GAME_HOST_ALLOW_EXTERNAL=true`
  unless the service already sets it. You can still add `GAME_HOST_ALLOW_EXTERNAL=true` under
  **Environment** on `gamedeck` in the Render dashboard. It is needed because the gn-math
  games load their scripts and assets from jsDelivr.
- **gn-math games in an existing database:** the database is seeded only when it is empty.
  On every start, `scripts/render/prepare.ts` checks for gn-math games and imports
  `seed/gn-math-games.json` (622 games) when they are missing. The worker then downloads the
  build of each game. The first start after the update does this once; later starts skip it.
  You can also run `npm run games:import-gnmirror` against the database yourself.

Steps: push the change (or press **Manual Deploy** on `gamedeck`), wait for the deploy,
open the site, and look for Bowmasters or OvO in the store. If a gn-math game shows a script
or loading error, check that `GAME_HOST_ALLOW_EXTERNAL` is `true` on `gamedeck`.
