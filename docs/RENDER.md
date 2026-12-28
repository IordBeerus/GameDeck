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

To update after pushing changes, press **Manual Deploy** on the service in Render.
