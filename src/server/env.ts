import path from "node:path";

function bool(v: string | undefined, fallback: boolean) {
  if (v === undefined || v === "") return fallback;
  return ["1", "true", "yes", "on"].includes(v.toLowerCase());
}

function num(v: string | undefined, fallback: number) {
  const n = Number(v);
  return Number.isFinite(n) && v !== "" && v !== undefined ? n : fallback;
}

export const env = {
  databaseUrl: process.env.DATABASE_URL ?? "postgresql://gamedeck:gamedeck@localhost:5432/gamedeck",
  appUrl: (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, ""),
  authSecret: process.env.BETTER_AUTH_SECRET ?? "",
  gameHostTemplate: process.env.GAME_HOST_URL_TEMPLATE ?? "http://{slug}.localhost:4100",
  gameHostPort: num(process.env.GAME_HOST_PORT, 4100),
  gameHostAllowExternal: bool(process.env.GAME_HOST_ALLOW_EXTERNAL, false),
  // Runtime data directory: excluded from build tracing.
  storageDir: path.resolve(/*turbopackIgnore: true*/ process.cwd(), process.env.STORAGE_DIR ?? "./storage"),
  githubToken: process.env.GITHUB_TOKEN || null,
  githubExtraQueries: (process.env.GITHUB_EXTRA_QUERIES ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean),
  githubDiscoveryLimit: num(process.env.GITHUB_DISCOVERY_LIMIT, 60),
  githubApiUrl: (process.env.GITHUB_API_URL ?? "https://api.github.com").replace(/\/$/, ""),
  githubCodeloadUrl: (process.env.GITHUB_CODELOAD_URL ?? "https://codeload.github.com").replace(/\/$/, ""),
  githubRawUrl: (process.env.GITHUB_RAW_URL ?? "https://raw.githubusercontent.com").replace(/\/$/, ""),
  syncScheduleEnabled: bool(process.env.SYNC_SCHEDULE_ENABLED, true),
  syncDiscoverEveryHours: num(process.env.SYNC_DISCOVER_EVERY_HOURS, 24),
  syncRefreshEveryHours: num(process.env.SYNC_REFRESH_EVERY_HOURS, 6),
  chromePath: process.env.CHROME_EXECUTABLE_PATH || null,
  adminEmail: process.env.ADMIN_EMAIL || null,
  isProd: process.env.NODE_ENV === "production",
};

/** True when the template is path based (https://games.example.com/{slug}): all games then share one origin. */
export const sharedGameOrigin = () => !env.gameHostTemplate.split("/")[2]?.includes("{slug}");

/** Base URL of a game's build. With a {slug} hostname each game gets its own origin. */
export function gameOrigin(slug: string) {
  return env.gameHostTemplate.replace("{slug}", slug).replace(/\/$/, "");
}

/** Pattern of all game origins, used for postMessage origin checks on the client. */
export function gameOriginPattern() {
  const [prefix, suffix] = env.gameHostTemplate.split("{slug}");
  return { prefix, suffix: (suffix ?? "").replace(/\/$/, "") };
}

export const buildsDir = () => path.join(/*turbopackIgnore: true*/ env.storageDir, "builds");
export const uploadsDir = () => path.join(/*turbopackIgnore: true*/ env.storageDir, "uploads");
export const capturesDir = () => path.join(/*turbopackIgnore: true*/ env.storageDir, "captures");
