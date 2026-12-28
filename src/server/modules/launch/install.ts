import { emulatorPage } from "./emulator-page";
import { MAX_ROM_BYTES, validateRom } from "./rom";
import { createWriteStream } from "node:fs";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { Readable, Transform } from "node:stream";
import { brotliDecompressSync, gunzipSync } from "node:zlib";
import { pipeline } from "node:stream/promises";
import { eq } from "drizzle-orm";
import * as tar from "tar";
import { db, schema } from "@/server/db";
import type { LaunchConfig } from "@/server/db/schema";
import { buildsDir, env } from "@/server/env";
import { onBuildInstalled } from "@/server/modules/catalog/ingest";

const MAX_ARCHIVE_BYTES = Number(process.env.MAX_ARCHIVE_MB ?? 400) * 1024 * 1024;
const MAX_BUILD_BYTES = Number(process.env.MAX_BUILD_MB ?? 500) * 1024 * 1024;

type Log = (line: string, progress?: number) => Promise<void> | void;

async function download(url: string, dest: string, limit: number, log: Log) {
  const headers: Record<string, string> = { "User-Agent": "GameDeck-Installer" };
  if (env.githubToken && /github\.com|githubusercontent\.com/.test(url)) headers.Authorization = `Bearer ${env.githubToken}`;
  let res = await fetch(url, { headers, redirect: "follow" });
  if ((res.status === 401 || res.status === 403 || res.status === 404) && headers.Authorization) {
    // Public files: an invalid or under-scoped token makes GitHub answer 404, so retry anonymously.
    delete headers.Authorization;
    res = await fetch(url, { headers, redirect: "follow" });
  }
  if (!res.ok || !res.body) throw new Error(`Download failed (${res.status}) for ${url}`);
  const declared = Number(res.headers.get("content-length"));
  if (declared && declared > limit) throw new Error(`Download is ${Math.round(declared / 1e6)} MB, above the ${Math.round(limit / 1e6)} MB limit`);
  let received = 0;
  let lastReport = 0;
  const counter = new Transform({
    transform(chunk, _enc, cb) {
      received += chunk.length;
      if (received > limit) return cb(new Error(`Download exceeded the ${Math.round(limit / 1e6)} MB limit`));
      if (received - lastReport > 5 * 1024 * 1024) {
        lastReport = received;
        void log(`Downloaded ${(received / 1e6).toFixed(1)} MB`);
      }
      cb(null, chunk);
    },
  });
  await pipeline(Readable.fromWeb(res.body as import("node:stream/web").ReadableStream), counter, createWriteStream(dest));
  return received;
}

export async function walkFiles(dir: string, base = dir): Promise<{ path: string; size: number }[]> {
  const out: { path: string; size: number }[] = [];
  for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await walkFiles(full, base)));
    else if (entry.isFile()) out.push({ path: path.relative(base, full).split(path.sep).join("/"), size: (await fs.stat(full)).size });
  }
  return out;
}

/** Extract only `subPath` of a GitHub tarball into `dest`, refusing links and path traversal. */
export async function extractSubdir(archive: string, dest: string, subPath: string) {
  const prefix = subPath.replace(/^\/+|\/+$/g, "");
  let total = 0;
  await fs.mkdir(dest, { recursive: true });
  await tar.x({
    file: archive,
    cwd: dest,
    strict: false,
    preservePaths: false,
    filter: (p, entry) => {
      const stat = entry as unknown as { type?: string; size?: number };
      if (stat.type && !["File", "Directory", "OldFile", "ContiguousFile"].includes(stat.type)) return false;
      const parts = p.split("/").slice(1); // drop "<repo>-<sha>/"
      const rel = parts.join("/");
      if (!rel || rel.includes("..")) return false;
      if (prefix && !(rel === prefix || rel.startsWith(`${prefix}/`))) return false;
      if (/(^|\/)(\.git|\.github)(\/|$)/.test(rel)) return false;
      total += stat.size ?? 0;
      if (total > MAX_BUILD_BYTES) throw new Error(`Build exceeds ${Math.round(MAX_BUILD_BYTES / 1e6)} MB`);
      return true;
    },
    strip: 1 + (prefix ? prefix.split("/").length : 0),
  });
}

/** Git LFS keeps large files outside the repository; downloads then contain small pointer files instead. */
async function findLfsPointers(dir: string) {
  const out: string[] = [];
  for (const f of await walkFiles(dir)) {
    if (f.size > 200) continue;
    const head = (await fs.readFile(path.join(dir, f.path), "utf8")).slice(0, 60);
    if (head.startsWith("version https://git-lfs.github.com/spec/")) out.push(f.path);
  }
  return out;
}

/**
 * Unity WebGL builds made without "decompression fallback" ship Build/*.gz or *.br files that a web server
 * must send with a Content-Encoding header. GameDeck unpacks them once at install time and serves the plain
 * files under the same names (the game host picks the type from the inner extension). `.unityweb` files are
 * left alone: Unity's own loader unpacks those.
 */
export async function unpackUnityBuild(dir: string) {
  let unpacked = 0;
  for (const f of await walkFiles(dir)) {
    if (!/(^|\/)Build\/[^/]+\.(gz|br)$/i.test(f.path)) continue;
    const file = path.join(dir, f.path);
    const bytes = await fs.readFile(file);
    const isGzip = bytes[0] === 0x1f && bytes[1] === 0x8b;
    let plain: Buffer;
    try {
      plain = f.path.toLowerCase().endsWith(".gz") ? (isGzip ? gunzipSync(bytes) : bytes) : brotliDecompressSync(bytes);
    } catch {
      continue; // not actually compressed; serve as is
    }
    if (plain.length > MAX_BUILD_BYTES) throw new Error(`Build exceeds ${Math.round(MAX_BUILD_BYTES / 1e6)} MB once unpacked`);
    await fs.writeFile(file, plain);
    unpacked++;
  }
  return unpacked;
}

export type InstallResult = { buildDir: string; fileCount: number; sizeBytes: number; warnings: string[] };

export async function installBuild(gameId: string, versionId: string, log: Log = () => {}): Promise<InstallResult> {
  const g = await db.query.game.findFirst({ where: eq(schema.game.id, gameId), with: { repository: true } });
  const version = await db.query.gameVersion.findFirst({ where: eq(schema.gameVersion.id, versionId) });
  if (!g || !version) throw new Error("Game or version not found");
  const launch = g.launchConfig as LaunchConfig | null;
  if (!launch) throw new Error("Game has no launch configuration");
  const [owner, repo] = g.repository.fullName.split("/");

  await db.update(schema.gameVersion).set({ buildStatus: "installing", error: null }).where(eq(schema.gameVersion.id, versionId));
  const target = path.join(buildsDir(), gameId, versionId);
  const staging = `${target}.staging-${process.pid}`;
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), "gamedeck-"));
  const warnings: string[] = [];

  try {
    await fs.rm(staging, { recursive: true, force: true });
    await fs.mkdir(staging, { recursive: true });

    if (launch.type === "html5") {
      const ref = version.commitSha ?? launch.ref;
      let entry = path.join(staging, launch.entry);
      if (launch.sourceUrl) {
        // One hosted page (gn-math): download just that file and serve it as index.html.
        await log(`Downloading single-file build from ${new URL(launch.sourceUrl).host}`, 10);
        await download(launch.sourceUrl, entry, MAX_ARCHIVE_BYTES, log);
        await log("Page downloaded", 60);
      } else {
        const url = `${env.githubCodeloadUrl}/${owner}/${repo}/tar.gz/${encodeURIComponent(ref)}`;
        await log(`Downloading ${owner}/${repo}@${ref.slice(0, 12)} from ${new URL(url).host}`, 10);
        const archive = path.join(tmp, "src.tar.gz");
        const bytes = await download(url, archive, MAX_ARCHIVE_BYTES, log);
        await log(`Archive downloaded (${(bytes / 1e6).toFixed(1)} MB); extracting ${launch.path || "repository root"}`, 50);
        await extractSubdir(archive, staging, launch.path);
        if (!(await fs.stat(entry).catch(() => null))) throw new Error(`Entry file ${launch.path ? `${launch.path}/` : ""}${launch.entry} was not found in the build`);
        const lfs = await findLfsPointers(staging);
        if (lfs.length) throw new Error(`${lfs.length} file(s) are stored with Git LFS (${lfs.slice(0, 2).join(", ")}), which GitHub's source downloads don't include`);
      }
      if (launch.engine === "unity" || g.adapter === "unity-webgl") {
        const n = await unpackUnityBuild(staging);
        await log(n ? `Unpacked ${n} compressed Unity build file(s)` : "Unity build needs no unpacking", 60);
      }
      const html = await fs.readFile(entry, "utf8");
      const external = [...html.matchAll(/<script[^>]+src=["'](https?:)?\/\/([^"'/]+)[^"']*["']/gi)].map((m) => m[2]);
      if (external.length && !env.gameHostAllowExternal) {
        warnings.push(`Entry page loads scripts from ${[...new Set(external)].join(", ")}; the game host blocks third-party scripts, so these will not load.`);
      }
    } else {
      const url =
        launch.source === "repo"
          ? `${env.githubRawUrl}/${owner}/${repo}/${encodeURIComponent(version.commitSha ?? launch.ref)}/${launch.path.split("/").map(encodeURIComponent).join("/")}`
          : (launch.url ?? `https://github.com/${owner}/${repo}/releases/download/${encodeURIComponent(launch.tag)}/${encodeURIComponent(launch.asset)}`);
      await log(`Downloading ROM from ${new URL(url).host}`, 20);
      const romTmp = path.join(tmp, "rom.bin");
      await download(url, romTmp, MAX_ROM_BYTES, log);
      const bytes = await fs.readFile(romTmp);
      const check = validateRom(launch.system, bytes);
      if (!check.ok) throw new Error(`ROM validation failed: ${check.reason}`);
      if (check.cgbOnly) warnings.push("ROM is Game Boy Color only; running in GBC mode.");
      const romFile = launch.system === "nes" ? "game.nes" : launch.system === "gbc" || check.cgbOnly ? "game.gbc" : "game.gb";
      await fs.writeFile(path.join(staging, romFile), bytes);
      await fs.writeFile(path.join(staging, "index.html"), emulatorPage({ title: g.title, system: check.cgbOnly ? "gbc" : launch.system, romFile }));
      await log(`ROM validated (${bytes.length} bytes) and emulator page generated`, 70);
    }

    const files = await walkFiles(staging);
    const sizeBytes = files.reduce((s, f) => s + f.size, 0);
    await fs.rm(target, { recursive: true, force: true });
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.rename(staging, target);

    await db
      .update(schema.gameVersion)
      .set({ buildStatus: "installed", buildDir: target, fileCount: files.length, sizeBytes, manifest: files, installedAt: new Date(), error: warnings.join(" ") || null })
      .where(eq(schema.gameVersion.id, versionId));
    await onBuildInstalled(gameId, versionId);
    await log(`Installed ${files.length} files (${(sizeBytes / 1e6).toFixed(1)} MB)`, 95);
    return { buildDir: target, fileCount: files.length, sizeBytes, warnings };
  } catch (err) {
    await fs.rm(staging, { recursive: true, force: true });
    await db.update(schema.gameVersion).set({ buildStatus: "failed", error: (err as Error).message }).where(eq(schema.gameVersion.id, versionId));
    throw err;
  } finally {
    await fs.rm(tmp, { recursive: true, force: true });
  }
}

export { emulatorPage, validateRom };
