/**
 * Runs all of GameDeck in one Render web service: website, game server and worker behind one port.
 * The game server and worker share this process to fit the free plan's 512 MB.
 * Requests carrying the games key (added by games-proxy.mjs) go to the game server; all others go
 * to the website.
 */
import { spawn, spawnSync } from "node:child_process";
import { timingSafeEqual } from "node:crypto";
import http from "node:http";

const PORT = Number(process.env.PORT || 10000);
const WEB_PORT = 3000;
const GAME_PORT = 4100;
const url = (direct?: string, host?: string) => (direct || (host ? `https://${host}` : "")).replace(/\/$/, "");

const appUrl = url(process.env.APP_URL, process.env.RENDER_EXTERNAL_HOSTNAME);
const gamesUrl = url(process.env.GAMES_URL, process.env.GAMES_HOST);
const key = Buffer.from(process.env.GAMES_PROXY_KEY || "");
if (!appUrl || !gamesUrl || !key.length) throw new Error("APP_URL, GAMES_URL (or GAMES_HOST) and GAMES_PROXY_KEY are required.");
if (new URL(appUrl).host === new URL(gamesUrl).host) throw new Error("Games must be served from a different address than the website.");

Object.assign(process.env, {
  APP_URL: appUrl,
  BETTER_AUTH_URL: appUrl,
  GAME_HOST_URL_TEMPLATE: `${gamesUrl}/{slug}`,
  GAME_HOST_PORT: String(GAME_PORT),
  SCREENSHOT_CAPTURE: "false", // no headless browser fits in the free plan
  // gn-math pages load their scripts and assets from jsDelivr. Default it on here too, so an
  // existing Render service gets it on redeploy even before the dashboard variable is added.
  GAME_HOST_ALLOW_EXTERNAL: process.env.GAME_HOST_ALLOW_EXTERNAL ?? "true",
});

const tsx = ["--import", "tsx"];
function run(args: string[]) {
  const r = spawnSync(process.execPath, args, { stdio: "inherit" });
  if (r.status !== 0) process.exit(r.status ?? 1);
}

function isGameRequest(req: http.IncomingMessage) {
  const given = Buffer.from(String(req.headers["x-gamedeck-games"] ?? ""));
  return given.length === key.length && timingSafeEqual(given, key);
}

async function main() {
  run([...tsx, "scripts/migrate.ts"]);
  run([...tsx, "scripts/render/prepare.ts"]);

  const web = spawn(process.execPath, ["--max-old-space-size=160", "node_modules/next/dist/bin/next", "start", "-p", String(WEB_PORT), "-H", "127.0.0.1"], { stdio: "inherit" });
  // If the website stops, stop everything so Render restarts the service.
  web.on("exit", (code) => {
    console.error(`[render] website stopped (${code})`);
    process.exit(1);
  });
  // Imported here, after the addresses above are in the environment.
  const { createGameHost } = await import("../../src/game-host/server");
  createGameHost().listen(GAME_PORT, "127.0.0.1");
  await import("../../src/worker/index");

  http
    .createServer((req, res) => {
      const toGames = isGameRequest(req);
      const headers = { ...req.headers };
      delete headers["x-gamedeck-games"];
      const upstream = http.request({ host: "127.0.0.1", port: toGames ? GAME_PORT : WEB_PORT, method: req.method, path: req.url, headers }, (up) => {
        res.writeHead(up.statusCode ?? 502, up.headers);
        up.pipe(res);
      });
      upstream.on("error", () => {
        if (!res.headersSent) res.writeHead(503, { "Content-Type": "text/plain", "Retry-After": "10" });
        res.end("GameDeck is starting. Reload in a few seconds.");
      });
      req.pipe(upstream);
    })
    .listen(PORT, "0.0.0.0", () => console.log(`[render] ${appUrl} (games: ${gamesUrl})`));

  for (const sig of ["SIGINT", "SIGTERM"] as const) {
    process.on(sig, () => {
      web.removeAllListeners("exit").kill(sig);
      process.exit(0);
    });
  }

  // Render's free plan wipes files on every restart: download installed games again, one at a time.
  const { restoreBuilds } = await import("./restore");
  await restoreBuilds();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
