/**
 * Builds dist/GameDeck.html: the whole offline edition of GameDeck in one file.
 *
 *   npm run single-file [-- --out dist/GameDeck.html] [-- --only 2048,thwaite]
 *
 * Needs a database with approved games and installed builds (npm run db:seed && npm run games:install).
 * What it does:
 *   1. reads the approved catalog (metadata, tags, genres, license, attribution, screenshots);
 *   2. packs each installed build: files the game references (followed from its start page),
 *      one copy of each audio track and font, long music re-encoded to 96 kbps MP3 where that
 *      saves space (the file's About page says which), gzip, base64;
 *   3. packs the NES and Game Boy emulators once, with their license texts;
 *   4. converts screenshots to WebP and embeds them;
 *   5. bundles the single-file app (React + the GameDeck stylesheet) and writes one HTML file.
 */
import "./load-env";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import zlib from "node:zlib";
import tailwind from "@tailwindcss/postcss";
import { and, asc, eq, inArray } from "drizzle-orm";
import * as esbuild from "esbuild";
import postcss from "postcss";
import sharp from "sharp";
import { db, pool, schema } from "../src/server/db";
import { buildsDir, capturesDir } from "../src/server/env";
import { emulatorPage } from "../src/server/modules/launch/emulator-page";
import { extOf as ext, mimeOf, unpackedMimeOf } from "../singlefile/src/mime";
import { slugify } from "../src/server/modules/metadata/build";

const run = promisify(execFile);
const ROOT = process.cwd();
const SF = path.join(ROOT, "singlefile");
const CACHE = path.join(ROOT, ".cache", "singlefile");
const args = process.argv.slice(2);
const argValue = (name: string) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const OUT = path.resolve(argValue("--out") ?? path.join(ROOT, "dist", "GameDeck.html"));
const ONLY = argValue("--only")?.split(",").map((s) => s.trim());
/** Hosted edition: let games use https (external scripts, images and requests), e.g. gn-math pages on jsDelivr. */
const ALLOW_EXTERNAL = args.includes("--allow-external");

/* ───────────── game-specific packing rules ───────────── */
type Rule = {
  /** Extra files to include (regex on the path inside the build). */
  include?: RegExp[];
  /** Files to leave out even if referenced. */
  exclude?: RegExp[];
  /** Requests under the first prefix are served from the second, e.g. high-res textures from the regular set. */
  aliasPrefixes?: [string, string][];
};
const RULES: Record<string, Rule> = {
  // The high-quality texture set duplicates the regular one; its requests fall back to it.
  hexgl: { exclude: [/^textures\.full\//], aliasPrefixes: [["textures.full/", "textures/"]] },
  // Only the playable copy at the root; packaged/ is a Chrome Web Store bundle of the same game.
  "javascript-snakes": { exclude: [/^packaged\//] },
  breakout: { exclude: [/^packaged\//] },
};

const SKIP_DIR = /(^|\/)(packaged|node_modules|\.git|\.github|test|tests|spec|docs?|examples?|screenshots?|promo|press|meta)(\/|$)/i;
const SKIP_EXT = new Set(["zip", "swf", "fla", "coffee", "po", "pot", "md", "markdown", "psd", "xcf", "ai", "sketch", "blend", "sh", "bat", "cmd", "yml", "yaml", "lock", "map", "ts", "tsx", "less", "scss", "sass", "py", "rb", "php", "ico", "exe", "dll", "apk", "ipa", "dmg", "rar", "7z", "gz", "tgz", "bz2", "xz", "nes", "gb", "gbc"]);
const TEXT_EXT = new Set(["html", "htm", "js", "mjs", "css", "json", "svg", "txt", "xml", "glsl", "frag", "vert", "fnt", "atlas", "tmx", "tsx", "csv", "vs", "fs"]);
const AUDIO_EXT = ["mp3", "ogg", "oga", "wav", "flac", "m4a", "aac", "opus", "weba"];
const FONT_EXT = ["woff2", "woff", "ttf", "otf", "eot", "svg"];
const stemOf = (p: string) => (p.includes(".") ? p.slice(0, p.lastIndexOf(".")) : p);
const baseOf = (p: string) => p.slice(p.lastIndexOf("/") + 1);

type PackFile = { path: string; bytes: Buffer; mime?: string };
type Package = { id: string; entry: string; files: PackFile[]; aliases: Record<string, string>; aliasPrefixes: [string, string][]; notes: string[] };

async function walk(dir: string, rel = ""): Promise<{ path: string; size: number }[]> {
  const out: { path: string; size: number }[] = [];
  for (const d of await fs.readdir(path.join(dir, rel), { withFileTypes: true })) {
    const p = rel ? `${rel}/${d.name}` : d.name;
    if (d.isDirectory()) out.push(...(await walk(dir, p)));
    else if (d.isFile()) out.push({ path: p, size: (await fs.stat(path.join(dir, p))).size });
  }
  return out;
}

async function cached(key: string, make: () => Promise<Buffer>) {
  const file = path.join(CACHE, key);
  if (existsSync(file)) return fs.readFile(file);
  const buf = await make();
  await fs.mkdir(CACHE, { recursive: true });
  await fs.writeFile(file, buf);
  return buf;
}

async function probeAudio(file: string) {
  try {
    const { stdout } = await run("ffprobe", ["-v", "error", "-show_entries", "format=duration,bit_rate", "-of", "csv=p=0", file]);
    const [duration, bitRate] = stdout.trim().split(",").map(Number);
    return { duration: duration || 0, bitRate: bitRate || 0 };
  } catch {
    return { duration: 0, bitRate: 0 };
  }
}

async function toMp3(file: string, kbps: number) {
  const data = await fs.readFile(file);
  const key = createHash("sha1").update(data).update(`mp3-${kbps}`).digest("hex") + ".mp3";
  return cached(key, async () => {
    const tmp = path.join(CACHE, `tmp-${process.pid}-${Date.now()}.mp3`);
    await fs.mkdir(CACHE, { recursive: true });
    await run("ffmpeg", ["-v", "error", "-y", "-i", file, "-vn", "-codec:a", "libmp3lame", "-b:a", `${kbps}k`, tmp]);
    const out = await fs.readFile(tmp);
    await fs.rm(tmp, { force: true });
    return out;
  });
}

/** Packs an installed HTML5 build: follows references from the start page and drops duplicates. */
/** Unity WebGL exports are packed whole: their loader builds file names at runtime. Build/*.gz|br were unpacked at install. */
async function packUnity(slug: string, buildDir: string, entry: string): Promise<Package> {
  const files: PackFile[] = [];
  for (const f of await walk(buildDir)) {
    if (/(^|\/)\.git(\/|$)/.test(f.path)) continue;
    const unpacked = /(^|\/)Build\/[^/]+\.(gz|br)$/i.test(f.path);
    files.push({ path: f.path, bytes: await fs.readFile(path.join(buildDir, f.path)), ...(unpacked ? { mime: unpackedMimeOf(f.path) } : {}) });
  }
  return { id: slug, entry, files, aliases: {}, aliasPrefixes: [], notes: [] };
}

async function packHtml5(slug: string, buildDir: string, entry: string): Promise<Package> {
  const rule = RULES[slug] ?? {};
  const all = await walk(buildDir);
  const notes: string[] = [];
  const isCandidate = (p: string) =>
    p === entry ||
    rule.include?.some((r) => r.test(p)) ||
    (!SKIP_DIR.test(p) && !SKIP_EXT.has(ext(p)) && !baseOf(p).startsWith(".") && !rule.exclude?.some((r) => r.test(p)) && !/^(license|licence|copying|readme|changelog|contributing|authors)(\.|$)/i.test(baseOf(p)));
  const candidates = all.filter((f) => isCandidate(f.path));
  const sizes = new Map(candidates.map((f) => [f.path, f.size]));

  // One copy per audio track and per font: keep the format every browser plays, alias the others to it.
  const aliases: Record<string, string> = {};
  const dropped = new Set<string>();
  const groups = new Map<string, string[]>();
  for (const f of candidates) {
    const e = ext(f.path);
    const kind = AUDIO_EXT.includes(e) ? "audio" : FONT_EXT.includes(e) && (e !== "svg" || /font/i.test(f.path)) ? "font" : null;
    if (!kind) continue;
    const key = `${kind}:${stemOf(f.path).toLowerCase()}`;
    groups.set(key, [...(groups.get(key) ?? []), f.path]);
  }
  for (const [key, paths] of groups) {
    if (paths.length < 2) continue;
    const order = key.startsWith("audio:") ? ["mp3", "m4a", "aac", "ogg", "oga", "opus", "weba", "wav", "flac"] : FONT_EXT;
    const keep = [...paths].sort((a, b) => order.indexOf(ext(a)) - order.indexOf(ext(b)))[0];
    for (const p of paths) if (p !== keep) { dropped.add(p); aliases[p] = keep; }
  }

  // Follow references from the start page (by file name, or by name without extension for audio
  // chosen at run time, e.g. "sounds/eat" + ".ogg").
  const live = candidates.filter((f) => !dropped.has(f.path)).map((f) => f.path);
  const byName = new Map<string, string[]>();
  for (const p of live) {
    const n = baseOf(p).toLowerCase();
    byName.set(n, [...(byName.get(n) ?? []), p]);
  }
  for (const [from, to] of Object.entries(aliases)) {
    const n = baseOf(from).toLowerCase();
    byName.set(n, [...(byName.get(n) ?? []), to]);
  }
  const include = new Set<string>([entry, ...live.filter((p) => rule.include?.some((r) => r.test(p)))]);
  const queue = [...include];
  while (queue.length) {
    const p = queue.pop()!;
    if (!TEXT_EXT.has(ext(p))) continue;
    const text = (await fs.readFile(path.join(buildDir, p), "utf8")).toLowerCase();
    for (const [name, targets] of byName) {
      const stem = stemOf(name);
      const hit = text.includes(name) || (stem.length > 2 && new RegExp(`['"/\\\\]${stem.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}['".]`).test(text));
      if (!hit) continue;
      for (const t of targets) if (!include.has(t)) { include.add(t); queue.push(t); }
    }
  }

  // Names built in code (e.g. "c" + i + ".png") can't be followed. When a folder of images or
  // sounds is already in use, take the rest of that folder too if it is small.
  const MEDIA = /\.(png|jpe?g|gif|webp|svg|bmp|mp3|ogg|oga|wav|m4a|json|fnt|atlas)$/i;
  const usedDirs = new Set([...include].filter((p) => MEDIA.test(p) && p.includes("/")).map((p) => p.slice(0, p.lastIndexOf("/"))));
  for (const dir of usedDirs) {
    const extra = live.filter((p) => !include.has(p) && MEDIA.test(p) && p.slice(0, p.lastIndexOf("/")) === dir);
    const size = extra.reduce((n, p) => n + (sizes.get(p) ?? 0), 0);
    if (extra.length && size <= 768 * 1024) for (const p of extra) include.add(p);
  }

  const files: PackFile[] = [];
  let reencoded = 0;
  for (const p of [...include].sort()) {
    const abs = path.join(buildDir, p);
    let bytes: Buffer = await fs.readFile(abs);
    let outPath = p;
    const e = ext(p);
    if (e === "flac" || e === "wav") {
      if (bytes.length > 48 * 1024) {
        bytes = await toMp3(abs, 96);
        outPath = `${stemOf(p)}.mp3`;
        aliases[p] = outPath;
        reencoded++;
      }
    } else if (AUDIO_EXT.includes(e) && bytes.length > 1024 * 1024) {
      const { duration, bitRate } = await probeAudio(abs);
      if (duration > 45 && bitRate > 112_000) {
        bytes = await toMp3(abs, 96);
        if (e !== "mp3") { outPath = `${stemOf(p)}.mp3`; aliases[p] = outPath; }
        reencoded++;
      }
    }
    files.push({ path: outPath, bytes });
  }
  // Aliases must point at files that exist.
  const present = new Set(files.map((f) => f.path));
  for (const [from, to] of Object.entries(aliases)) {
    const target = aliases[to] && !present.has(to) ? aliases[to] : to;
    if (present.has(target)) aliases[from] = target;
    else delete aliases[from];
  }
  if (reencoded) notes.push(`${reencoded} audio file${reencoded === 1 ? " was" : "s were"} re-encoded to 96 kbps MP3 to fit in one file.`);
  const skipped = [...sizes.keys()].filter((p) => !include.has(p) && !dropped.has(p)).length;
  if (dropped.size) notes.push(`${dropped.size} duplicate audio or font file${dropped.size === 1 ? "" : "s"} in other formats left out.`);
  if (skipped) notes.push(`${skipped} file${skipped === 1 ? "" : "s"} the game never loads (sources, tools, promo art) left out.`);
  return { id: slug, entry, files, aliases, aliasPrefixes: rule.aliasPrefixes ?? [], notes };
}

function encodePackage(pkg: Package) {
  let offset = 0;
  const index = pkg.files.map((f) => {
    const row = [f.path, f.mime ?? mimeOf(f.path), offset, f.bytes.length] as const;
    offset += f.bytes.length;
    return row;
  });
  const header = Buffer.from(JSON.stringify({ entry: pkg.entry, files: index, aliases: pkg.aliases, aliasPrefixes: pkg.aliasPrefixes }));
  const len = Buffer.alloc(4);
  len.writeUInt32LE(header.length);
  const raw = Buffer.concat([len, header, ...pkg.files.map((f) => f.bytes)]);
  const gz = zlib.gzipSync(raw, { level: 9 });
  return { base64: gz.toString("base64"), rawBytes: raw.length, packedBytes: gz.length, fileCount: pkg.files.length };
}

function packageRoot(name: string) {
  let dir = path.dirname(require.resolve(name));
  while (!existsSync(path.join(dir, "package.json"))) dir = path.dirname(dir);
  return dir;
}

async function packEmulators(): Promise<Package> {
  const hostPublic = path.join(ROOT, "src", "game-host", "public");
  const jsnes = packageRoot("jsnes");
  const wasmboy = packageRoot("wasmboy");
  const file = async (p: string) => fs.readFile(p);
  const files: PackFile[] = [
    { path: "__gamedeck/emulators/jsnes.min.js", bytes: await file(path.join(jsnes, "dist", "jsnes.min.js")) },
    { path: "__gamedeck/emulators/wasmboy.wasm.iife.js", bytes: await file(path.join(wasmboy, "dist", "wasmboy.wasm.iife.js")) },
    { path: "__gamedeck/emulator-nes.js", bytes: await file(path.join(hostPublic, "emulator-nes.js")) },
    { path: "__gamedeck/emulator-gb.js", bytes: await file(path.join(hostPublic, "emulator-gb.js")) },
    { path: "__gamedeck/emulator.css", bytes: await file(path.join(hostPublic, "emulator.css")) },
  ];
  return { id: "emulators", entry: "", files, aliases: {}, aliasPrefixes: [], notes: [] };
}

async function licenseText(pkg: string) {
  const dir = packageRoot(pkg);
  for (const n of ["LICENSE", "LICENSE.md", "LICENSE.txt", "COPYING"]) if (existsSync(path.join(dir, n))) return fs.readFile(path.join(dir, n), "utf8");
  return "";
}

/* ───────────── images ───────────── */
async function toWebpDataUrl(input: Buffer, width: number, pixel: boolean) {
  const key = createHash("sha1").update(input).update(`webp-${width}-${pixel}`).digest("hex") + ".webp";
  const out = await cached(key, async () => {
    const img = sharp(input, { animated: false }).rotate();
    const meta = await img.metadata();
    const w = Math.min(width, meta.width ?? width);
    return img.resize({ width: w, kernel: pixel ? "nearest" : "lanczos3", withoutEnlargement: !pixel }).webp({ quality: 78 }).toBuffer();
  });
  return `data:image/webp;base64,${out.toString("base64")}`;
}

async function download(url: string): Promise<Buffer | null> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(15_000), headers: { "User-Agent": "GameDeck single-file builder" } });
    if (!res.ok) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    return buf.length > 0 && buf.length < 15 * 1024 * 1024 ? buf : null;
  } catch {
    return null;
  }
}

/* ───────────── descriptions ───────────── */
function offlineDescription(html: string) {
  return html
    .replace(/<img\b[^>]*>/gi, "") // screenshots are shown in the gallery; remote images can't load offline
    .replace(/<(video|iframe|picture|source)\b[^>]*>(?:[\s\S]*?<\/\1>)?/gi, "")
    .replace(/<a\s+([^>]*?)href="([^"]+)"([^>]*)>/gi, (m, a, href, b) =>
      /^https?:/i.test(href) ? `<a ${a}href="${href}"${b} target="_blank" rel="noopener noreferrer">` : `<a ${a}${b}>`,
    )
    .replace(/<p>\s*<\/p>/g, "");
}

/* ───────────── main ───────────── */
async function main() {
  const t0 = Date.now();
  const games = await db.query.game.findMany({
    where: eq(schema.game.status, "approved"),
    with: { repository: true },
    orderBy: [asc(schema.game.featuredRank), asc(schema.game.title)],
  });
  const selected = ONLY ? games.filter((g) => ONLY.includes(g.slug) || ONLY.includes(slugify(g.title))) : games;
  const ids = selected.map((g) => g.id);
  const [tags, genres, assets, versions] = await Promise.all([
    db.select({ gameId: schema.gameTag.gameId, name: schema.tag.name, slug: schema.tag.slug, weight: schema.gameTag.weight }).from(schema.gameTag).innerJoin(schema.tag, eq(schema.tag.id, schema.gameTag.tagId)).where(inArray(schema.gameTag.gameId, ids)),
    db.select({ gameId: schema.gameGenre.gameId, name: schema.genre.name, slug: schema.genre.slug }).from(schema.gameGenre).innerJoin(schema.genre, eq(schema.genre.id, schema.gameGenre.genreId)).where(inArray(schema.gameGenre.gameId, ids)),
    db.select().from(schema.gameAsset).where(and(inArray(schema.gameAsset.gameId, ids), eq(schema.gameAsset.hidden, false))).orderBy(asc(schema.gameAsset.position)),
    db.select().from(schema.gameVersion).where(inArray(schema.gameVersion.gameId, ids)),
  ]);

  const packages: { id: string; base64: string }[] = [];
  const images: Record<string, string> = {};
  const catalog = [];
  const HIDE_TAGS = new Set(["free-to-play", "open-source"]);

  for (const g of selected) {
    const slug = slugify(g.title);
    const repo = g.repository;
    const version = versions.find((v) => v.id === g.currentVersionId) ?? null;
    const launch = g.launchConfig as { type?: string; entry?: string; system?: string; path?: string; asset?: string } | null;
    process.stdout.write(`• ${g.title} … `);

    // Package
    let pkgInfo: { id: string; rawBytes: number; packedBytes: number; fileCount: number; notes: string[] } | null = null;
    let unplayableReason: string | null = null;
    const buildDir = version?.buildDir ?? (version ? path.join(buildsDir(), g.id, version.id) : null);
    const installed = Boolean(buildDir && existsSync(buildDir) && version?.buildStatus === "installed");
    if (g.adapter === "none" || !launch) {
      unplayableReason = g.launchError ?? "This repository doesn't publish a playable build, so there is nothing to run here.";
    } else if (!installed) {
      unplayableReason = "The build wasn't installed when this file was made.";
    } else if (g.adapter === "html5-static" || g.adapter === "unity-webgl") {
      const pkg = g.adapter === "unity-webgl" ? await packUnity(slug, buildDir!, launch.entry ?? "index.html") : await packHtml5(slug, buildDir!, launch.entry ?? "index.html");
      const base = (launch as { basePath?: string }).basePath;
      if (base) pkg.aliasPrefixes.push([base.replace(/^\/+/, ""), ""]);
      const enc = encodePackage(pkg);
      packages.push({ id: slug, base64: enc.base64 });
      pkgInfo = { id: slug, rawBytes: enc.rawBytes, packedBytes: enc.packedBytes, fileCount: enc.fileCount, notes: pkg.notes };
    } else {
      const system = (launch.system ?? g.platform) as "nes" | "gb" | "gbc";
      const romName = (await fs.readdir(buildDir!)).find((f) => /\.(nes|gbc?|rom)$/i.test(f));
      if (!romName) unplayableReason = "The ROM wasn't found in the installed build.";
      else {
        const pkg: Package = {
          id: slug,
          entry: "index.html",
          files: [
            { path: "index.html", bytes: Buffer.from(emulatorPage({ title: g.title, system, romFile: romName })) },
            { path: romName, bytes: await fs.readFile(path.join(buildDir!, romName)) },
          ],
          aliases: {},
          aliasPrefixes: [],
          notes: [],
        };
        const enc = encodePackage(pkg);
        packages.push({ id: slug, base64: enc.base64 });
        pkgInfo = { id: slug, rawBytes: enc.rawBytes, packedBytes: enc.packedBytes, fileCount: enc.fileCount, notes: [] };
      }
    }

    // Screenshots: GameDeck captures first, then README images that can be downloaded.
    const mine = assets.filter((a) => a.gameId === g.id && a.kind === "screenshot");
    let ordered = [...mine.filter((a) => a.origin === "capture"), ...mine.filter((a) => a.origin !== "capture")];
    // No screenshots: show the cover art on cards and the game page.
    if (!ordered.length) ordered = assets.filter((a) => a.gameId === g.id && a.kind === "cover");
    const pixel = g.platform !== "web";
    const loaded: { a: (typeof ordered)[number]; buf: Buffer; plain: boolean }[] = [];
    for (const a of ordered) {
      if (loaded.length >= 8) break;
      let buf: Buffer | null = null;
      if (a.url.startsWith("/media/captures/")) {
        const file = path.join(capturesDir(), a.url.slice("/media/captures/".length));
        if (existsSync(file)) buf = await fs.readFile(file);
      } else if (/^https:\/\//.test(a.url)) {
        buf = await download(a.url);
      }
      if (!buf) continue;
      // A capture of a mostly blank screen (e.g. a text game's white start page) goes after README images.
      let plain = false;
      try {
        const st = await sharp(buf).stats();
        plain = st.channels.slice(0, 3).reduce((n, c) => n + c.stdev, 0) / 3 < 18;
      } catch {
        continue;
      }
      loaded.push({ a, buf, plain });
    }
    loaded.sort((x, y) => Number(x.plain) - Number(y.plain));
    const shots: { id: string; caption: string; width: number | null; height: number | null }[] = [];
    for (const { a, buf } of loaded.slice(0, 5)) {
      try {
        const id = `${slug}-${shots.length}`;
        images[id] = await toWebpDataUrl(buf, 960, pixel && a.origin === "capture");
        shots.push({ id, caption: a.attribution ?? (a.origin === "capture" ? "Captured by GameDeck from the hosted build" : "From the repository README"), width: a.width, height: a.height });
      } catch {
        /* unsupported image format */
      }
    }

    const contributors = (repo.contributors as { login: string; contributions: number; htmlUrl?: string }[] | null) ?? [];
    const releases = (repo.releases as { tagName: string; name?: string | null; publishedAt?: string | null; htmlUrl?: string }[] | null) ?? [];
    catalog.push({
      slug,
      title: g.title,
      kind: g.kind,
      platform: g.platform,
      shortDescription: g.shortDescription,
      descriptionHtml: offlineDescription(g.description ?? ""),
      developer: g.developer,
      developerUrl: g.developerUrl,
      tags: tags.filter((t) => t.gameId === g.id && !HIDE_TAGS.has(t.slug)).sort((a, b) => (b.weight ?? 0) - (a.weight ?? 0)).slice(0, 8).map(({ name, slug }) => ({ name, slug })),
      genres: genres.filter((t) => t.gameId === g.id).map(({ name, slug }) => ({ name, slug })),
      controls: g.controls ?? null,
      compat: g.browserCompat ?? null,
      releaseDate: g.releaseDate ? new Date(g.releaseDate).toISOString() : null,
      lastUpdatedAt: g.lastUpdatedAt?.toISOString() ?? null,
      featuredRank: g.featuredRank,
      license: {
        spdx: repo.licenseCheck?.spdx ?? repo.licenseSpdx ?? null,
        name: repo.licenseName ?? repo.licenseCheck?.spdx ?? null,
        note: g.licenseNote,
        text: repo.licenseText ?? null,
      },
      attribution: g.attribution,
      repo: {
        fullName: repo.fullName,
        url: repo.htmlUrl,
        homepage: repo.homepage,
        stars: repo.stars,
        forks: repo.forks,
        archived: repo.archived,
        createdAt: repo.ghCreatedAt?.toISOString() ?? null,
        pushedAt: repo.pushedAt?.toISOString() ?? null,
        syncedAt: repo.lastSyncedAt?.toISOString() ?? null,
        language: repo.language,
      },
      version: version ? { label: version.version, ref: version.ref, commit: version.commitSha, source: version.source } : null,
      contributors: contributors.slice(0, 10).map((c) => ({ login: c.login, contributions: c.contributions })),
      releases: releases.slice(0, 5).map((r) => ({ tag: r.tagName, name: r.name ?? null, publishedAt: r.publishedAt ?? null })),
      screenshots: shots,
      playable: Boolean(pkgInfo),
      unplayableReason,
      package: pkgInfo,
      adapter: g.adapter,
    });
    console.log(pkgInfo ? `${pkgInfo.fileCount} files, ${(pkgInfo.packedBytes / 1e6).toFixed(2)} MB packed, ${shots.length} screenshots` : `not playable (${unplayableReason})`);
  }

  // webportlist catalog: web ports that run on their own live pages (externalUrl). They are not packed.
  const webportFile = path.join(ROOT, "seed", "webport-games.json");
  if (existsSync(webportFile)) {
    const list = JSON.parse(await fs.readFile(webportFile, "utf8")) as { title: string; author: string | null; authorLink: string | null; page: string; source: string | null; cover?: string | null }[];
    const taken = new Set(catalog.map((c) => c.slug));
    let added = 0;
    const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
    for (const w of list) {
      if (!/^https:\/\//.test(w.page) || taken.has(slugify(w.title))) continue;
      const base = slugify(w.title);
      let slug = base;
      for (let i = 2; taken.has(slug); i++) slug = `${base}-${i}`;
      taken.add(slug);
      let host = w.page;
      try { host = new URL(w.page).host; } catch {}
      const shots: { id: string; caption: string; width: number | null; height: number | null }[] = [];
      const coverFile = w.cover ? path.join(ROOT, w.cover) : null;
      if (coverFile && existsSync(coverFile)) {
        try {
          const id = `${slug}-0`;
          images[id] = await toWebpDataUrl(await fs.readFile(coverFile), 640, false);
          shots.push({ id, caption: `Cover art for ${w.title}`, width: null, height: null });
        } catch {}
      }
      catalog.push({
        slug,
        title: w.title,
        kind: "html5",
        platform: "web",
        shortDescription: `A web port from the webportlist catalog. It runs on ${host}.`,
        descriptionHtml: `<p>${esc(w.title)} is a web port listed in the <a href="https://github.com/webportlist/catalog" target="_blank" rel="noopener noreferrer">webportlist catalog</a>. It runs on its own site, ${esc(host)}.</p>`,
        developer: w.author ?? "webportlist community",
        developerUrl: w.authorLink,
        tags: [{ name: "Web port", slug: "web-port" }, { name: "HTML5", slug: "html5" }],
        genres: [],
        controls: null,
        compat: null,
        releaseDate: null,
        lastUpdatedAt: null,
        featuredRank: null,
        license: { spdx: null, name: null, note: `Web port listed in the webportlist catalog; it runs on the porter's own site (${host}).`, text: null },
        attribution: `Port by ${w.author ?? "an unknown porter"} (webportlist catalog)`,
        repo: { fullName: "webportlist/catalog", url: w.source ?? "https://github.com/webportlist/catalog", homepage: w.page, stars: null, forks: null, archived: false, createdAt: null, pushedAt: null, syncedAt: null, language: "HTML" },
        version: null,
        contributors: [],
        releases: [],
        screenshots: shots,
        playable: true,
        unplayableReason: null,
        package: null,
        adapter: "web-link",
        externalUrl: w.page,
      } satisfies Record<string, unknown>);
      added++;
    }
    console.log(`• webportlist catalog … ${added} web ports added`);
  }

  // Emulators (shared by every retro game)
  const emulatorNotices: { name: string; version: string; license: string; url: string; text: string }[] = [];
  // Always included: games the person adds from ROMs need them too.
  {
    const enc = encodePackage(await packEmulators());
    packages.push({ id: "emulators", base64: enc.base64 });
    const ver = async (p: string) => JSON.parse(await fs.readFile(path.join(packageRoot(p), "package.json"), "utf8")).version as string;
    emulatorNotices.push(
      { name: "JSNES", version: await ver("jsnes"), license: "Apache-2.0", url: "https://github.com/bfirsh/jsnes", text: await licenseText("jsnes") },
      { name: "WasmBoy", version: await ver("wasmboy"), license: "GPL-3.0-or-later", url: "https://github.com/torch2424/wasmBoy", text: await licenseText("wasmboy") },
    );
    console.log(`• Emulators … ${(enc.packedBytes / 1e6).toFixed(2)} MB packed`);
  }

  // App bundle
  const boot = await esbuild.transform(await fs.readFile(path.join(SF, "src", "runtime", "boot.js"), "utf8"), { minify: true, target: "es2018" });
  const built = await esbuild.build({
    entryPoints: [path.join(SF, "src", "main.tsx")],
    bundle: true,
    write: false,
    minify: true,
    format: "iife",
    target: ["es2020", "chrome100", "firefox100", "safari16"],
    jsx: "automatic",
    legalComments: "none",
    define: {
      "process.env.NODE_ENV": '"production"',
      __BOOT_JS__: JSON.stringify(boot.code),
      __ALLOW_EXTERNAL__: JSON.stringify(ALLOW_EXTERNAL),
      __BUILD_INFO__: JSON.stringify({ builtAt: new Date().toISOString(), games: catalog.length }),
    },
    alias: { "@sf": path.join(SF, "src") },
    // "@/…" imports (shared server modules: ROM checks, license rules, README parsing) resolve through tsconfig.json paths.
    tsconfig: path.join(ROOT, "tsconfig.json"),
    logLevel: "warning",
  });
  const appJs = built.outputFiles[0].text;

  // Styles: Tailwind with the GameDeck stylesheet, scanning only the single-file sources.
  const globals = (await fs.readFile(path.join(ROOT, "src", "app", "globals.css"), "utf8")).replace('@import "tailwindcss";', "");
  const cssInput = `@import "tailwindcss" source(none);\n@source "${path.join(SF, "src").replace(/\\/g, "/")}";\n${globals}\n${await fs.readFile(path.join(SF, "src", "styles.css"), "utf8")}`;
  const css = (await postcss([tailwind({ base: SF, optimize: { minify: true } })]).process(cssInput, { from: path.join(SF, "src", "index.css") })).css;

  // Assemble
  const safeJson = (v: unknown) => JSON.stringify(v).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
  const data = { catalog, images, emulatorNotices, trademark: "Steam and Valve are trademarks of Valve Corporation. GameDeck is not affiliated with Valve." };
  const ext = ALLOW_EXTERNAL ? " https:" : "";
  const csp = [
    "default-src 'none'",
    `script-src 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval' blob: data:${ext}`,
    `style-src 'unsafe-inline' blob: data:${ext}`,
    `img-src blob: data:${ext}`,
    `media-src blob: data:${ext}`,
    `font-src blob: data:${ext}`,
    // GitHub is only contacted when the person adds a game from a link. Game iframes get their own connect-src.
    `connect-src blob: data: https://api.github.com https://raw.githubusercontent.com${ext}`,
    // Hosted pages may set <base href="https://cdn.jsdelivr.net/..."> (gn-math games).
    ...(ALLOW_EXTERNAL ? ["base-uri 'self' https:"] : []),
    "worker-src blob: data:",
    "child-src blob: data: about:",
    `frame-src blob: data: about:${ext}`,
    "form-action 'none'",
  ].join("; ");
  const template = await fs.readFile(path.join(SF, "template.html"), "utf8");
  const html = template
    .replace("%CSP%", csp)
    .replace("/*%CSS%*/", () => css)
    .replace("%DATA%", () => safeJson(data))
    .replace("%PACKAGES%", () => packages.map((p) => `<script type="application/octet-stream" id="gd-pkg-${p.id}">${p.base64}</script>`).join("\n"))
    .replace("/*%APP%*/", () => appJs.replace(/<\/script/gi, "<\\/script"));
  await fs.mkdir(path.dirname(OUT), { recursive: true });
  await fs.writeFile(OUT, html);
  const total = Buffer.byteLength(html);
  console.log(`\nWrote ${path.relative(ROOT, OUT)}: ${(total / 1e6).toFixed(1)} MB, ${catalog.length} games (${catalog.filter((c) => c.playable).length} playable), ${((Date.now() - t0) / 1000).toFixed(0)}s`);
  await pool.end();
}

main().catch(async (e) => {
  console.error(e);
  await pool.end().catch(() => {});
  process.exit(1);
});
