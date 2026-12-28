/**
 * GameDeck game host.
 *
 * Serves installed game builds from an origin that is separate from the web app, so a
 * game can never read GameDeck cookies or call its API as the signed-in user. With the
 * default template (http://{slug}.localhost:4100) every game also gets its own origin,
 * isolating games' localStorage/IndexedDB/service workers from each other.
 *
 * Every HTML document gets:
 *  - the bridge script (loading progress, volume, screenshots, errors → parent via postMessage)
 *  - a strict Content-Security-Policy: only GameDeck can frame it, and third-party scripts,
 *    trackers and network calls are blocked unless GAME_HOST_ALLOW_EXTERNAL=true.
 */
import "../../scripts/load-env";
import { createReadStream } from "node:fs";
import fs from "node:fs/promises";
import http from "node:http";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { and, eq, ne } from "drizzle-orm";
import { db, schema } from "../server/db";
import { env } from "../server/env";

const require = createRequire(import.meta.url);
const PUBLIC_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "public");

// Resolve package roots via their main entry (both packages restrict subpath exports).
function packageRoot(name: string) {
  let dir = path.dirname(require.resolve(name));
  while (!require("node:fs").existsSync(path.join(dir, "package.json"))) dir = path.dirname(dir);
  return dir;
}
const JSNES = packageRoot("jsnes");
const WASMBOY = packageRoot("wasmboy");
const VENDOR: Record<string, { file: string; type: string }> = {
  "jsnes.min.js": { file: path.join(JSNES, "dist/jsnes.min.js"), type: "text/javascript" },
  "wasmboy.wasm.iife.js": { file: path.join(WASMBOY, "dist/wasmboy.wasm.iife.js"), type: "text/javascript" },
  "LICENSE-jsnes.txt": { file: path.join(JSNES, "LICENSE"), type: "text/plain; charset=utf-8" },
  "LICENSE-wasmboy.txt": { file: path.join(WASMBOY, "LICENSE"), type: "text/plain; charset=utf-8" },
};

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".htm": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".map": "application/json",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".bmp": "image/bmp",
  ".mp3": "audio/mpeg",
  ".ogg": "audio/ogg",
  ".oga": "audio/ogg",
  ".wav": "audio/wav",
  ".m4a": "audio/mp4",
  ".aac": "audio/aac",
  ".flac": "audio/flac",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".ogv": "video/ogg",
  ".wasm": "application/wasm",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
  ".eot": "application/vnd.ms-fontobject",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml",
  ".nes": "application/octet-stream",
  ".gb": "application/octet-stream",
  ".gbc": "application/octet-stream",
  ".data": "application/octet-stream",
  ".bin": "application/octet-stream",
  ".glsl": "text/plain",
  ".obj": "text/plain",
  ".mtl": "text/plain",
  ".tmx": "application/xml",
  ".fnt": "text/plain",
  ".atlas": "text/plain",
  ".webmanifest": "application/manifest+json",
  ".appcache": "text/cache-manifest",
};

type Resolved = {
  gameId: string;
  slug: string;
  title: string;
  versionId: string;
  version: string;
  buildDir: string;
  manifest: { path: string; size: number }[];
  adapter: string;
  basePath: string | null;
  attribution: string;
  expires: number;
};

const cache = new Map<string, Resolved | null>();

async function resolveGame(slug: string): Promise<Resolved | null> {
  const hit = cache.get(slug);
  if (hit !== undefined && (hit === null || hit.expires > Date.now())) return hit;
  const g = await db.query.game.findFirst({
    where: and(eq(schema.game.slug, slug), ne(schema.game.status, "rejected")),
    with: { repository: true },
  });
  let resolved: Resolved | null = null;
  if (g?.currentVersionId) {
    const v = await db.query.gameVersion.findFirst({ where: eq(schema.gameVersion.id, g.currentVersionId) });
    if (v?.buildDir && v.buildStatus === "installed") {
      resolved = {
        gameId: g.id,
        slug: g.slug,
        title: g.title,
        versionId: v.id,
        version: v.version,
        buildDir: v.buildDir,
        manifest: v.manifest ?? [],
        adapter: g.adapter,
        basePath: (g.launchConfig as { basePath?: string } | null)?.basePath ?? null,
        attribution: g.attribution,
        expires: Date.now() + 10_000,
      };
    }
  }
  cache.set(slug, resolved);
  if (!resolved) setTimeout(() => cache.delete(slug), 5_000);
  return resolved;
}

const template = new URL(env.gameHostTemplate.replace("{slug}", "__slug__"));
const hostMode = template.hostname.includes("__slug__");
const [hostPrefix, hostSuffix] = template.host.split("__slug__");
const pathPrefix = hostMode ? "" : template.pathname.split("__slug__")[0];

function slugFromRequest(req: http.IncomingMessage, url: URL): { slug: string | null; rest: string } {
  if (hostMode) {
    const host = (req.headers.host ?? "").toLowerCase();
    if (host.startsWith(hostPrefix) && host.endsWith(hostSuffix)) {
      const slug = host.slice(hostPrefix.length, host.length - hostSuffix.length);
      return { slug: /^[a-z0-9-]+$/.test(slug) ? slug : null, rest: url.pathname };
    }
    return { slug: null, rest: url.pathname };
  }
  if (!url.pathname.startsWith(pathPrefix)) return { slug: null, rest: url.pathname };
  const after = url.pathname.slice(pathPrefix.length);
  const [slug, ...rest] = after.split("/");
  return { slug: /^[a-z0-9-]+$/.test(slug) ? slug : null, rest: `/${rest.join("/")}` };
}

/** True when `target` is strictly inside `base` (a bare prefix match would also accept sibling folders like `v1-other`). */
function isInside(base: string, target: string) {
  const rel = path.relative(base, target);
  return !!rel && !rel.startsWith("..") && !path.isAbsolute(rel);
}

function csp() {
  const ext = env.gameHostAllowExternal;
  return [
    "default-src 'self' data: blob:",
    `script-src 'self' 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval' blob:${ext ? " https:" : ""}`,
    "style-src 'self' 'unsafe-inline' https:",
    `img-src 'self' data: blob:${ext ? " https:" : ""}`,
    "font-src 'self' data: https:",
    "media-src 'self' data: blob:",
    `connect-src 'self' data: blob:${ext ? " https: wss:" : ""}`,
    "worker-src 'self' blob:",
    "frame-src 'self' blob: data:",
    `frame-ancestors 'self' ${env.appUrl}`,
    // Hosted pages may set a <base href> to their asset CDN (e.g. gn-math pages on jsDelivr).
    `base-uri 'self'${ext ? " https:" : ""}`,
    "form-action 'self'",
  ].join("; ");
}

function baseHeaders(contentType: string, extra: Record<string, string> = {}) {
  return {
    "Content-Type": contentType,
    "X-Content-Type-Options": "nosniff",
    // Path templates need the referrer (within the game host only) to place root-relative requests.
    "Referrer-Policy": hostMode ? "no-referrer" : "same-origin",
    "Cross-Origin-Resource-Policy": "cross-origin",
    "Access-Control-Allow-Origin": "*",
    ...extra,
  };
}

function send(res: http.ServerResponse, status: number, body: string, type = "text/plain; charset=utf-8", extra: Record<string, string> = {}) {
  res.writeHead(status, baseHeaders(type, { "Cache-Control": "no-store", ...extra }));
  res.end(body);
}

function notFoundPage(message: string) {
  return `<!doctype html><meta charset="utf-8"><title>GameDeck game host</title><style>body{background:#0e141b;color:#c7d5e0;font:15px Arial,sans-serif;display:grid;place-items:center;height:100vh;margin:0}div{max-width:420px;text-align:center}h1{color:#66c0f4;font-size:20px}</style><div><h1>Game not available</h1><p>${message}</p></div>`;
}

function injectBridge(html: string, r: Resolved) {
  // Path templates serve every game from one host, so root-relative GameDeck files need the game's prefix.
  const base = hostMode ? "" : `${pathPrefix}${r.slug}`;
  if (base) html = html.replace(/(["'])\/__gamedeck\//g, `$1${base}/__gamedeck/`);
  const tag = `<script src="${base}/__gamedeck/bridge.js" data-app-origin="${env.appUrl}" data-game="${r.slug}" data-version="${r.versionId}"></script>`;
  if (/<head[^>]*>/i.test(html)) return html.replace(/<head[^>]*>/i, (m) => `${m}\n${tag}`);
  if (/<html[^>]*>/i.test(html)) return html.replace(/<html[^>]*>/i, (m) => `${m}\n<head>${tag}</head>`);
  return `${tag}\n${html}`;
}

async function serveFile(req: http.IncomingMessage, res: http.ServerResponse, file: string, r: Resolved | null, opts: { maxAge?: number } = {}) {
  const stat = await fs.stat(file).catch(() => null);
  if (!stat || !stat.isFile()) return false;
  let ext = path.extname(file).toLowerCase();
  // Unity builds' .gz/.br files were unpacked at install time: serve them as what they contain (e.g. .wasm.br → application/wasm).
  if (r?.adapter === "unity-webgl" && (ext === ".gz" || ext === ".br")) ext = path.extname(file.slice(0, -ext.length)).toLowerCase();
  const type = MIME[ext] ?? "application/octet-stream";
  const etag = `"${stat.size.toString(16)}-${Math.floor(stat.mtimeMs).toString(16)}"`;

  if (type.startsWith("text/html") && r) {
    const html = injectBridge(await fs.readFile(file, "utf8"), r);
    res.writeHead(200, baseHeaders(type, { "Content-Security-Policy": csp(), "Cache-Control": "no-cache" }));
    res.end(html);
    return true;
  }

  if (req.headers["if-none-match"] === etag) {
    res.writeHead(304, { ETag: etag });
    res.end();
    return true;
  }
  const headers = baseHeaders(type, {
    ETag: etag,
    "Accept-Ranges": "bytes",
    "Cache-Control": opts.maxAge ? `public, max-age=${opts.maxAge}` : "public, max-age=300",
  });
  const range = req.headers.range?.match(/^bytes=(\d*)-(\d*)$/);
  if (range && (range[1] || range[2])) {
    const start = range[1] ? Number(range[1]) : Math.max(0, stat.size - Number(range[2]));
    const end = range[1] && range[2] ? Math.min(Number(range[2]), stat.size - 1) : stat.size - 1;
    if (start >= stat.size || start > end) {
      res.writeHead(416, { "Content-Range": `bytes */${stat.size}` });
      res.end();
      return true;
    }
    res.writeHead(206, { ...headers, "Content-Range": `bytes ${start}-${end}/${stat.size}`, "Content-Length": String(end - start + 1) });
    if (req.method === "HEAD") return res.end(), true;
    createReadStream(file, { start, end }).pipe(res);
    return true;
  }
  res.writeHead(200, { ...headers, "Content-Length": String(stat.size) });
  if (req.method === "HEAD") return res.end(), true;
  createReadStream(file).pipe(res);
  return true;
}

async function handleInternal(req: http.IncomingMessage, res: http.ServerResponse, rest: string, r: Resolved | null) {
  const name = rest.replace(/^\/__gamedeck\//, "");
  if (name === "health") return send(res, 200, "ok");
  if (name.startsWith("emulators/")) {
    const v = VENDOR[name.slice("emulators/".length)];
    if (!v) return send(res, 404, "Not found");
    res.writeHead(200, baseHeaders(v.type, { "Cache-Control": "public, max-age=86400" }));
    return createReadStream(v.file).pipe(res);
  }
  if (!r) return send(res, 404, "Unknown game");
  if (name === "manifest.json") {
    const files = r.manifest.map((f) => ({ url: `/${f.path.split("/").map(encodeURIComponent).join("/")}`, size: f.size }));
    files.push({ url: "/", size: r.manifest.find((f) => f.path === "index.html")?.size ?? 0 });
    if (r.adapter === "nes-jsnes") files.push({ url: "/__gamedeck/emulators/jsnes.min.js", size: 0 }, { url: "/__gamedeck/emulator-nes.js", size: 0 }, { url: "/__gamedeck/emulator.css", size: 0 });
    if (r.adapter === "gb-wasmboy") files.push({ url: "/__gamedeck/emulators/wasmboy.wasm.iife.js", size: 0 }, { url: "/__gamedeck/emulator-gb.js", size: 0 }, { url: "/__gamedeck/emulator.css", size: 0 });
    files.push({ url: "/__gamedeck/bridge.js", size: 0 });
    return send(
      res,
      200,
      JSON.stringify({ gameId: r.gameId, slug: r.slug, title: r.title, versionId: r.versionId, version: r.version, totalBytes: r.manifest.reduce((s, f) => s + f.size, 0), files }),
      "application/json; charset=utf-8",
    );
  }
  const file = path.join(PUBLIC_DIR, path.normalize(name).replace(/^(\.\.[/\\])+/, ""));
  if (!isInside(PUBLIC_DIR, file)) return send(res, 403, "Forbidden");
  const extra: Record<string, string> = name === "sw.js" ? { "Service-Worker-Allowed": "/" } : {};
  const stat = await fs.stat(file).catch(() => null);
  if (!stat?.isFile()) return send(res, 404, "Not found");
  const type = MIME[path.extname(file)] ?? "application/octet-stream";
  if (type.startsWith("text/html")) extra["Content-Security-Policy"] = csp();
  const headers = baseHeaders(type, { "Cache-Control": "no-cache", ...extra });
  res.writeHead(200, headers);
  createReadStream(file).pipe(res);
}

export function createGameHost() {
  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? "/", `http://${req.headers.host ?? "localhost"}`);
      if (req.method !== "GET" && req.method !== "HEAD") return send(res, 405, "Method not allowed");
      const { slug, rest } = slugFromRequest(req, url);
      if (url.pathname === "/__gamedeck/health") return send(res, 200, "ok");
      // With a path template, a game asking for "/ball.png" leaves out its own prefix. Send it there.
      const from = !hostMode && req.headers.referer ? URL.parse(req.headers.referer) : null;
      const owner = from && slugFromRequest(req, from).slug;
      if (owner && slug !== owner && !url.pathname.startsWith(`${pathPrefix}${owner}/`) && !(slug && (await resolveGame(slug)))) {
        res.writeHead(307, { Location: `${pathPrefix}${owner}${url.pathname}${url.search}`, "Cache-Control": "no-store" });
        return res.end();
      }
      if (!slug) return send(res, 404, notFoundPage("No game specified."), "text/html; charset=utf-8");
      const r = await resolveGame(slug);
      if (rest.startsWith("/__gamedeck/")) return await handleInternal(req, res, rest, r);
      if (!r) return send(res, 404, notFoundPage("This game has no installed browser build yet."), "text/html; charset=utf-8");

      let rel: string;
      // Builds made for a GitHub Pages project site request their files under /<repo>/.
      const local = r.basePath && rest.startsWith(r.basePath) ? `/${rest.slice(r.basePath.length)}` : rest;
      try {
        rel = decodeURIComponent(local);
      } catch {
        return send(res, 400, "Bad request");
      }
      const target = path.normalize(path.join(r.buildDir, rel));
      if (path.resolve(target) !== path.resolve(r.buildDir) && !isInside(r.buildDir, target)) return send(res, 403, "Forbidden");
      const stat = await fs.stat(target).catch(() => null);
      const file = stat?.isDirectory() ? path.join(target, "index.html") : target;
      if (stat?.isDirectory() && !local.endsWith("/")) {
        res.writeHead(301, { Location: `${rest}/${url.search}` });
        return res.end();
      }
      if (await serveFile(req, res, file, r)) return;
      return send(res, 404, "Not found");
    } catch (err) {
      console.error("[game-host]", err);
      if (!res.headersSent) send(res, 500, "Internal error");
      else res.end();
    }
  });
}

if (process.argv[1] && /server\.(ts|js)$/.test(process.argv[1])) {
  const server = createGameHost();
  server.listen(env.gameHostPort, () => {
    console.log(`[game-host] serving builds on ${env.gameHostTemplate.replace("{slug}", "<slug>")} (port ${env.gameHostPort})`);
  });
}
