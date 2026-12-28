/**
 * Turns what the person gives GameDeck (files from their computer or a GitHub link) into a draft game
 * they can review before it is saved. Everything here runs in the browser. GitHub is only contacted
 * when adding from a link: api.github.com for repository details and raw.githubusercontent.com for files.
 */
import { unzipSync } from "fflate";
import type { Classification, ReleaseInfo } from "@/server/db/schema";
import { classifyRepository, findStaticBuild, findUnityBuild, isUnityProject } from "@/server/modules/github/classify";
import { detectLicenseFromText, licenseName } from "@/server/modules/github/license";
import { parseReadmeWith, resolveLink, type RepoRef } from "@/server/modules/github/readme-core";
import { emulatorPage } from "@/server/modules/launch/emulator-page";
import { detectRomSystem, gbHeaderTitle, MAX_ROM_BYTES, validateRom } from "@/server/modules/launch/rom";
import { browserCompatFor, cleanDescription, deriveTags, EMULATOR_CONTROLS, guessGenres, pickTitle, slugify } from "@/server/modules/metadata/build";
import type { Compat, Controls, Game } from "./data";
import { extOf } from "./mime";
import { lfsPointers, unityTitle, unpackUnityFiles, usesThreads } from "./unity";
import { MAX_GAME_BYTES, MAX_GAME_FILES, META_FILE, newUserId, type ExportMeta, type NewGame, type UserFile } from "./usergames";

export type Platform = Game["platform"];
export type Rights = NonNullable<Game["userAdded"]>["rights"];

export type Draft = {
  source: "file" | "github";
  sourceLabel: string;
  kind: Game["kind"];
  platform: Platform;
  /** "unity" for Unity WebGL exports. */
  engine: "unity" | null;
  title: string;
  shortDescription: string;
  developer: string;
  developerUrl: string | null;
  genres: string[];
  tags: string[];
  descriptionHtml: string;
  /** Start page (HTML5) or ROM path (retro). */
  entry: string;
  entryOptions: string[];
  files: UserFile[];
  images: { src: string; caption: string }[];
  controls: Controls;
  compat: Compat;
  license: Game["license"];
  attribution: string;
  repo: Game["repo"];
  version: Game["version"];
  releases: Game["releases"];
  warnings: string[];
  totalBytes: number;
  /** GitHub only: files still to download when the person confirms. */
  plan: GithubPlan | null;
};

const ROM_EXT = new Set(["nes", "gb", "gbc"]);
const JUNK = /(^|\/)(__MACOSX|\.git|\.svn|\.hg|\.github|\.idea|\.vscode)(\/|$)|(^|\/)(\.DS_Store|Thumbs\.db|desktop\.ini|\.gitignore|\.gitattributes|\.npmignore)$/i;
/** Source art and installers a game never loads at runtime; left out to save space. */
const NOT_RUNTIME = /\.(psd|xcf|kra|ase|aseprite|blend|blend1|fla|ai|sketch|exe|dmg|apk|ipa|msi)$/i;

const EMPTY_REPO: Game["repo"] = { fullName: "", url: "", homepage: null, stars: null, forks: null, archived: false, createdAt: null, pushedAt: null, syncedAt: null, language: null };

function prettyName(name: string) {
  const stem = name.replace(/\.[a-z0-9]+$/i, "").replace(/[-_.]+/g, " ").trim();
  return stem ? stem.replace(/\b\w/g, (c) => c.toUpperCase()) : "Untitled game";
}

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);
}

export function textToHtml(text: string) {
  return text
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => `<p>${escapeHtml(p).replace(/\n/g, "<br>")}</p>`)
    .join("");
}

function normalizePath(p: string): string | null {
  const parts: string[] = [];
  for (const part of p.replace(/\\/g, "/").split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") return null;
    parts.push(part);
  }
  return parts.length ? parts.join("/") : null;
}

/* ───────────────────────── From the person's computer ───────────────────────── */

export type PickedFile = { path: string; file: File };

/** Files from a folder picker (webkitdirectory) or a multi-file picker. */
export function fromFileList(list: FileList | File[]): PickedFile[] {
  return [...list].map((file) => ({ path: (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name, file }));
}

/** Files and folders dropped on the page, read recursively. */
export async function fromDrop(dt: DataTransfer): Promise<PickedFile[]> {
  const entries = [...dt.items].map((i) => (i.kind === "file" ? i.webkitGetAsEntry?.() : null)).filter(Boolean) as FileSystemEntry[];
  if (!entries.length) return fromFileList(dt.files);
  const out: PickedFile[] = [];
  const walk = async (entry: FileSystemEntry, prefix: string): Promise<void> => {
    if (out.length > MAX_GAME_FILES) throw new Error(`That's more than ${MAX_GAME_FILES} files. Add the game's folder rather than a folder that contains many projects.`);
    if (entry.isFile) {
      const file = await new Promise<File>((res, rej) => (entry as FileSystemFileEntry).file(res, rej));
      out.push({ path: `${prefix}${entry.name}`, file });
    } else if (entry.isDirectory) {
      const reader = (entry as FileSystemDirectoryEntry).createReader();
      for (;;) {
        const batch = await new Promise<FileSystemEntry[]>((res, rej) => reader.readEntries(res, rej));
        if (!batch.length) break;
        for (const child of batch) await walk(child, `${prefix}${entry.name}/`);
      }
    }
  };
  for (const e of entries) await walk(e, "");
  return out;
}

async function readAll(picked: PickedFile[], onProgress?: (done: number, total: number) => void) {
  const kept = picked.map((p) => ({ ...p, path: normalizePath(p.path) })).filter((p): p is PickedFile => !!p.path && !JUNK.test(p.path));
  if (kept.length > MAX_GAME_FILES) throw new Error(`That's ${kept.length.toLocaleString()} files. Games added to GameDeck can have up to ${MAX_GAME_FILES.toLocaleString()}. For a Unity game, choose its WebGL build folder rather than the whole project.`);
  const total = kept.reduce((s, p) => s + p.file.size, 0);
  if (total > MAX_GAME_BYTES) throw new Error(`That's ${Math.round(total / 1e6)} MB. Games added to GameDeck can be up to ${Math.round(MAX_GAME_BYTES / 1e6)} MB.`);
  const out: UserFile[] = [];
  let done = 0;
  for (const p of kept) {
    out.push({ path: p.path, bytes: new Uint8Array(await p.file.arrayBuffer()) });
    done += p.file.size;
    onProgress?.(done, total);
  }
  return out;
}

/** Reads what the person picked and returns a draft to review. */
export async function draftFromFiles(picked: PickedFile[], onProgress?: (done: number, total: number) => void, onUnpack?: (file: string) => void): Promise<Draft> {
  if (!picked.length) throw new Error("No files were chosen.");
  if (picked.length === 1) {
    const { file } = picked[0];
    const ext = extOf(file.name);
    if (ext === "zip") {
      if (file.size > MAX_GAME_BYTES) throw new Error(`That .zip is ${Math.round(file.size / 1e6)} MB. Games added to GameDeck can be up to ${Math.round(MAX_GAME_BYTES / 1e6)} MB.`);
      const bytes = new Uint8Array(await file.arrayBuffer());
      let unzipped: Record<string, Uint8Array>;
      // The zip lists each file's size, so a .zip that would unpack past the limit is stopped before using the memory.
      let declared = 0;
      let declaredFiles = 0;
      try {
        unzipped = unzipSync(bytes, {
          filter: (f) => {
            if (f.name.endsWith("/")) return false;
            declared += f.originalSize;
            declaredFiles++;
            return declared <= MAX_GAME_BYTES && declaredFiles <= MAX_GAME_FILES;
          },
        });
      } catch {
        throw new Error("This .zip couldn't be opened. It may be damaged or use a format browsers can't read (for example, encrypted zips).");
      }
      if (declared > MAX_GAME_BYTES) throw new Error(`This .zip unpacks to ${Math.round(declared / 1e6)} MB. Games added to GameDeck can be up to ${Math.round(MAX_GAME_BYTES / 1e6)} MB.`);
      if (declaredFiles > MAX_GAME_FILES) throw new Error(`This .zip has ${declaredFiles.toLocaleString()} files. Games added to GameDeck can have up to ${MAX_GAME_FILES.toLocaleString()}.`);
      const files: UserFile[] = [];
      let total = 0;
      for (const [name, data] of Object.entries(unzipped)) {
        const path = normalizePath(name);
        if (!path || JUNK.test(path)) continue;
        total += data.length;
        files.push({ path, bytes: data });
      }
      if (files.length > MAX_GAME_FILES) throw new Error(`This .zip has ${files.length.toLocaleString()} files. Games added to GameDeck can have up to ${MAX_GAME_FILES.toLocaleString()}.`);
      if (total > MAX_GAME_BYTES) throw new Error(`This .zip unpacks to ${Math.round(total / 1e6)} MB. Games added to GameDeck can be up to ${Math.round(MAX_GAME_BYTES / 1e6)} MB.`);
      return draftFromTree(files, file.name, onUnpack);
    }
    if (ROM_EXT.has(ext) || (file.size <= MAX_ROM_BYTES && !["html", "htm"].includes(ext))) {
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (ROM_EXT.has(ext) || detectRomSystem(bytes)) return romDraft([{ path: file.name, bytes }], file.name, null);
    }
    if (!["html", "htm"].includes(ext)) {
      throw new Error("GameDeck can add a game's folder or .zip, a single .html file, or a .nes, .gb or .gbc ROM.");
    }
  }
  const files = await readAll(picked, onProgress);
  const label = picked.length === 1 ? picked[0].file.name : (normalizePath(picked[0].path)?.split("/")[0] ?? "Chosen files");
  return draftFromTree(files, label, onUnpack);
}

function stripCommonRoot(files: UserFile[]) {
  let out = files;
  for (;;) {
    const first = out[0]?.path.split("/")[0];
    if (!first || out.some((f) => !f.path.includes("/") || f.path.split("/")[0] !== first)) return out;
    out = out.map((f) => ({ ...f, path: f.path.slice(first.length + 1) }));
  }
}

function readMeta(files: UserFile[]): { meta: ExportMeta | null; rest: UserFile[] } {
  const m = files.find((f) => f.path === META_FILE);
  if (!m) return { meta: null, rest: files };
  try {
    const meta = JSON.parse(new TextDecoder().decode(m.bytes)) as ExportMeta;
    if (meta?.format === "gamedeck-game") return { meta, rest: files.filter((f) => f !== m) };
  } catch {
    /* not ours */
  }
  return { meta: null, rest: files };
}

function engineCheck(paths: string[]) {
  if (paths.some((p) => /\.pck$|(^|\/)project\.godot$/i.test(p))) {
    throw new Error("This is a Godot project or export. GameDeck plays HTML5 games, Unity WebGL exports and NES, Game Boy and Game Boy Color homebrew; Godot isn't supported.");
  }
}

const depth = (p: string) => p.split("/").length;

function entryCandidates(paths: string[]) {
  const html = paths.filter((p) => /\.html?$/i.test(p) && !/(^|\/)(node_modules|tests?|spec|docs\/api|coverage)\//i.test(p));
  const score = (p: string) => (/(^|\/)index\.html?$/i.test(p) ? 0 : 1) * 100 + depth(p) * 10 + (/(^|\/)(dist|build|public|www|game|release|out)\//i.test(p) ? 0 : 1);
  return html.sort((a, b) => score(a) - score(b) || a.localeCompare(b));
}

function htmlInfo(files: UserFile[], entry: string) {
  const f = files.find((x) => x.path === entry);
  const html = f ? new TextDecoder().decode(f.bytes.subarray(0, 400_000)) : "";
  const title = html.match(/<title[^>]*>([^<]{1,120})<\/title>/i)?.[1]?.replace(/\s+/g, " ").trim() ?? null;
  const description = html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']{1,400})["']/i)?.[1] ?? null;
  const external = [...new Set([...html.matchAll(/<(?:script|link)\b[^>]+(?:src|href)=["'](?:https?:)?\/\/([^"'/]+)[^"']*["']/gi)].map((m) => m[1]))];
  const sourceOnly = /<script[^>]+src=["'][^"']+\.(tsx?|jsx)["']/i.test(html) || /src=["']\/src\/main\./i.test(html) || /%PUBLIC_URL%/.test(html);
  return { title: title ? decodeEntities(title) : null, description: description ? decodeEntities(description) : null, external, sourceOnly };
}

function decodeEntities(s: string) {
  return s.replace(/&(amp|lt|gt|quot|#39|#x27|nbsp);/g, (_, e) => ({ amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'", "#x27": "'", nbsp: " " })[e as string] ?? _);
}

async function draftFromTree(input: UserFile[], label: string, onUnpack?: (file: string) => void): Promise<Draft> {
  const { meta, rest } = readMeta(stripCommonRoot(input));
  const files = stripCommonRoot(rest).filter((f) => !NOT_RUNTIME.test(f.path));
  if (!files.length) throw new Error("There are no game files in what you chose.");
  const paths = files.map((f) => f.path);
  engineCheck(paths);
  const unity = findUnityBuild(paths);
  if (unity) return unityDraft(files, unity, label, meta, onUnpack);
  if (isUnityProject(paths)) {
    throw new Error("This is a Unity project, not a WebGL export. In Unity, open File › Build Settings (Build Profiles in Unity 6), choose Web/WebGL and build, then add the folder Unity creates: it has an index.html and a Build folder.");
  }
  const entries = entryCandidates(paths);
  const roms = files.filter((f) => ROM_EXT.has(extOf(f.path))).sort((a, b) => depth(a.path) - depth(b.path));
  if ((!entries.length || meta?.kind === "retro") && roms.length) return romDraft(roms, label, meta, files);
  if (!entries.length) throw new Error("There's no .html page in what you chose, so there's nothing to start. Choose the folder that contains the game's index.html, or a ROM.");

  const entry = meta?.entry && entries.includes(meta.entry) ? meta.entry : entries[0];
  const info = htmlInfo(files, entry);
  const warnings: string[] = [];
  if (info.sourceOnly || (paths.includes("package.json") && !paths.some((p) => /\.m?js$/i.test(p) && !p.startsWith("src/") && !p.includes("node_modules/")))) {
    warnings.push("This looks like source code that needs a build step (for example npm run build) before it can run. If the game doesn't start, add the built folder instead, often called dist or build.");
  }
  if (info.external.length) {
    warnings.push(`The start page loads files from other websites (${info.external.slice(0, 3).join(", ")}${info.external.length > 3 ? "…" : ""}). Games in GameDeck run offline, so those files won't load and the game may not work. Games that include their libraries work best.`);
  }
  const title = meta?.title || info.title || prettyName(label);
  const description = meta?.shortDescription || info.description || "";
  const totalBytes = files.reduce((s, f) => s + f.bytes.length, 0);
  return {
    source: "file",
    sourceLabel: label,
    kind: "html5",
    platform: "web",
    engine: null,
    title: cleanDescription(title, 80) || "Untitled game",
    shortDescription: cleanDescription(description),
    developer: meta?.developer ?? "",
    developerUrl: null,
    genres: meta?.genres?.length ? meta.genres : guessGenres([], `${title} ${description}`),
    tags: ["HTML5"],
    descriptionHtml: description ? textToHtml(description) : "",
    entry,
    entryOptions: entries.slice(0, 50),
    files,
    images: [],
    controls: null,
    compat: browserCompatFor("html5-static", { text: `${title} ${description}`, topics: [] }),
    license: licenseFrom(files, meta),
    attribution: "",
    repo: meta?.source.repo ? { ...EMPTY_REPO, fullName: meta.source.repo, url: `https://github.com/${meta.source.repo}` } : EMPTY_REPO,
    version: meta?.source.commit || meta?.source.ref ? { label: meta.source.commit?.slice(0, 7) ?? meta.source.ref ?? "", ref: meta.source.ref, commit: meta.source.commit, source: "github" } : null,
    releases: [],
    warnings,
    totalBytes,
    plan: null,
  };
}

async function unityDraft(all: UserFile[], unity: NonNullable<ReturnType<typeof findUnityBuild>>, label: string, meta: ExportMeta | null, onUnpack?: (file: string) => void): Promise<Draft> {
  const prefix = unity.path ? `${unity.path}/` : "";
  const files = all.filter((f) => !prefix || f.path.startsWith(prefix)).map((f) => (prefix ? { ...f, path: f.path.slice(prefix.length) } : f));
  const lfs = lfsPointers(files);
  if (lfs.length) throw new Error(`${lfs[0]} is a Git LFS pointer, not the real file. Download the build with Git LFS (or from where the game is published) and add that.`);
  await unpackUnityFiles(files, onUnpack);
  const html = new TextDecoder().decode(files.find((f) => f.path === unity.entry)?.bytes.subarray(0, 400_000) ?? new Uint8Array());
  const title = meta?.title || unityTitle(html) || prettyName(label);
  const warnings: string[] = [];
  if (usesThreads(files, html)) warnings.push("This Unity build uses multithreading, which needs web server settings a file opened from disk can't have. It may not start; a build without multithreading works best.");
  if (unity.path) warnings.push(`Using the Unity build in ${unity.path}. Other files you chose were left out.`);
  return {
    source: "file",
    sourceLabel: label,
    kind: "html5",
    platform: "web",
    engine: "unity",
    title: cleanDescription(title, 80) || "Untitled game",
    shortDescription: meta?.shortDescription ?? "",
    developer: meta?.developer ?? (html.match(/companyName\s*:\s*["']([^"']{1,80})["']/)?.[1] ?? "").replace(/^DefaultCompany$/, ""),
    developerUrl: null,
    genres: meta?.genres?.length ? meta.genres : guessGenres([], title),
    tags: ["Unity"],
    descriptionHtml: meta?.shortDescription ? textToHtml(meta.shortDescription) : "",
    entry: unity.entry,
    entryOptions: [unity.entry],
    files,
    images: [],
    controls: null,
    compat: browserCompatFor("unity-webgl", { text: title, topics: [] }),
    license: licenseFrom(files, meta),
    attribution: "",
    repo: meta?.source.repo ? { ...EMPTY_REPO, fullName: meta.source.repo, url: `https://github.com/${meta.source.repo}` } : EMPTY_REPO,
    version: null,
    releases: [],
    warnings,
    totalBytes: files.reduce((s, f) => s + f.bytes.length, 0),
    plan: null,
  };
}

function licenseTextFrom(files: UserFile[]) {
  const f = files.find((x) => /^(licen[cs]e|copying|unlicense)([._-][a-z0-9.-]+)?(\.(md|txt|markdown))?$/i.test(x.path));
  return f ? new TextDecoder().decode(f.bytes.subarray(0, 100_000)) : null;
}

/** The license stated in a re-added GameDeck export, or identified from a license file included with the game. */
function licenseFrom(files: UserFile[], meta: ExportMeta | null): Game["license"] {
  const text = licenseTextFrom(files);
  if (meta?.license?.spdx || meta?.license?.name) return { spdx: meta.license.spdx, name: meta.license.name ?? licenseName(meta.license.spdx), note: null, text };
  const spdx = detectLicenseFromText(text);
  return { spdx, name: licenseName(spdx), note: spdx ? "Identified from the license file included with the game." : null, text };
}

function romTitle(bytes: Uint8Array, fileName: string) {
  const header = gbHeaderTitle(bytes);
  // Game Boy header titles are short and usually upper case; prefer the file name unless the header looks like a real title.
  if (header && /[a-z]/.test(header) && header.length > 3) return header;
  return prettyName(fileName.split("/").pop() ?? fileName);
}

function romDraft(roms: UserFile[], label: string, meta: ExportMeta | null, allFiles: UserFile[] = roms): Draft {
  const usable: { file: UserFile; system: "nes" | "gb" | "gbc"; problem: string | null }[] = roms.map((file) => {
    const e = extOf(file.path);
    const system = detectRomSystem(file.bytes) ?? (ROM_EXT.has(e) ? (e as "nes" | "gb" | "gbc") : "gb");
    const check = validateRom(system, file.bytes);
    return { file, system, problem: check.ok ? null : (check.reason ?? "it isn't a valid ROM") };
  });
  const ok = usable.filter((u) => !u.problem);
  if (!ok.length) {
    const u = usable[0];
    throw new Error(`${u.file.path.split("/").pop()} can't run here: ${u.problem}.`);
  }
  const first = ok[0];
  const platform = first.system;
  const adapter = platform === "nes" ? "nes-jsnes" : "gb-wasmboy";
  const title = meta?.title || romTitle(first.file.bytes, first.file.path);
  const warnings: string[] = [];
  const skipped = usable.filter((u) => u.problem);
  if (skipped.length) warnings.push(`${skipped.length} other ROM${skipped.length === 1 ? "" : "s"} can't run here (${skipped[0].file.path.split("/").pop()}: ${skipped[0].problem}).`);
  return {
    source: "file",
    sourceLabel: label,
    kind: "retro",
    platform,
    engine: null,
    title,
    shortDescription: meta?.shortDescription ?? "",
    developer: meta?.developer ?? "",
    developerUrl: null,
    genres: meta?.genres?.length ? meta.genres : ["Casual"],
    tags: ["Homebrew", platform === "nes" ? "NES" : platform === "gbc" ? "Game Boy Color" : "Game Boy"],
    descriptionHtml: meta?.shortDescription ? textToHtml(meta.shortDescription) : "",
    entry: first.file.path,
    entryOptions: ok.map((u) => u.file.path),
    files: ok.map((u) => u.file),
    images: [],
    controls: EMULATOR_CONTROLS[adapter] as Controls,
    compat: browserCompatFor(adapter, { text: "", topics: [] }),
    license: licenseFrom(allFiles, meta),
    attribution: "",
    repo: meta?.source.repo ? { ...EMPTY_REPO, fullName: meta.source.repo, url: `https://github.com/${meta.source.repo}` } : EMPTY_REPO,
    version: null,
    releases: [],
    warnings,
    totalBytes: first.file.bytes.length,
    plan: null,
  };
}

/* ───────────────────────── Saving a reviewed draft ───────────────────────── */

export type DraftForm = { title: string; shortDescription: string; developer: string; genre: string; entry: string; rights: Rights };

/** Builds the game record and the files to store from a reviewed draft. */
export function buildNewGame(d: Draft, f: DraftForm): NewGame {
  const id = newUserId();
  const title = f.title.trim().slice(0, 80) || "Untitled game";
  let files: UserFile[] = d.files;
  let entry = f.entry || d.entry;
  let platform = d.platform;
  if (d.kind === "retro") {
    const rom = d.files.find((x) => x.path === entry) ?? d.files[0];
    if (!rom) throw new Error("The ROM is missing.");
    const system = detectRomSystem(rom.bytes) ?? (d.platform as "nes" | "gb" | "gbc");
    const check = validateRom(system, rom.bytes);
    if (!check.ok) throw new Error(`This ROM can't run here: ${check.reason}.`);
    platform = check.cgbOnly ? "gbc" : system;
    const romFile = system === "nes" ? "game.nes" : platform === "gbc" ? "game.gbc" : "game.gb";
    files = [
      { path: "index.html", bytes: new TextEncoder().encode(emulatorPage({ title, system: platform as "nes" | "gb" | "gbc", romFile })) },
      { path: romFile, bytes: rom.bytes },
    ];
    entry = "index.html";
  } else if (!d.files.some((x) => x.path === entry)) {
    throw new Error("Choose the page that starts the game.");
  }
  const developer = f.developer.trim().slice(0, 80);
  const genre = f.genre.trim();
  const now = new Date().toISOString();
  const fromGithub = d.source === "github";
  const attribution = fromGithub
    ? d.attribution
    : [`"${title}"${developer ? ` by ${developer}` : ""}`, d.repo.url ? `Source: ${d.repo.url}` : `Added by you from ${d.sourceLabel}`].join(" · ");
  const game: Game = {
    slug: "",
    title,
    kind: d.kind,
    platform,
    shortDescription: f.shortDescription.trim().slice(0, 300),
    descriptionHtml: d.descriptionHtml || (f.shortDescription.trim() ? textToHtml(f.shortDescription.trim()) : ""),
    developer: developer || (fromGithub ? d.developer : "Unknown developer"),
    developerUrl: d.developerUrl,
    tags: d.tags.map((name) => ({ name, slug: slugify(name) })),
    genres: genre ? [{ name: genre, slug: slugify(genre) }] : [],
    controls: d.controls,
    compat: d.compat,
    releaseDate: null,
    lastUpdatedAt: null,
    featuredRank: null,
    license: d.license,
    attribution,
    repo: d.repo,
    version: d.version,
    contributors: [],
    releases: d.releases,
    screenshots: d.images.map((img) => ({ id: "", caption: img.caption, width: null, height: null })),
    playable: true,
    unplayableReason: null,
    package: { id, rawBytes: 0, packedBytes: 0, fileCount: files.length, notes: [] },
    adapter: d.kind === "retro" ? (platform === "nes" ? "nes-jsnes" : "gb-wasmboy") : d.engine === "unity" ? "unity-webgl" : "html5-static",
    userAdded: { id, addedAt: now, source: d.source, sourceLabel: d.sourceLabel, rights: fromGithub ? null : f.rights },
  };
  return { game, entry, files, images: d.images.map((i) => i.src) };
}

/* ───────────────────────── From a GitHub link ───────────────────────── */

const API = "https://api.github.com";
const RAW = "https://raw.githubusercontent.com";

export type GithubQuota = { remaining: number; limit: number; resetAt: number } | null;
let quota: GithubQuota = null;
export const githubQuota = () => quota;

export type GithubPlan = {
  owner: string;
  repo: string;
  commit: string;
  kind: "files" | "rom" | "release-rom";
  files: { path: string; size: number }[];
  /** For "files": the folder the build lives in, stripped from stored paths. */
  base: string;
  release?: { tag: string; asset: string; size: number; pageUrl: string };
};

export function parseGithubInput(raw: string): { owner: string; repo: string; ref: string | null; path: string | null } | null {
  let s = raw.trim().replace(/^git\+/, "").replace(/\.git$/, "").replace(/\/+$/, "");
  if (!s) return null;
  const pages = s.match(/^(?:https?:\/\/)?([a-z0-9-]+)\.github\.io(?:\/([^/?#]+))?/i);
  if (pages) return { owner: pages[1], repo: pages[2] ?? `${pages[1]}.github.io`, ref: null, path: null };
  s = s.replace(/^(?:https?:\/\/)?(?:www\.)?github\.com\//i, "").replace(/^git@github\.com:/i, "");
  const m = s.match(/^([A-Za-z0-9-]{1,39})\/([A-Za-z0-9._-]{1,100})(?:\/(?:tree|blob)\/([^/?#]+)(?:\/([^?#]*))?)?(?:[?#].*)?$/);
  if (!m) return null;
  return { owner: m[1], repo: m[2], ref: m[3] ? decodeURIComponent(m[3]) : null, path: m[4] ? decodeURIComponent(m[4]).replace(/\/+$/, "") : null };
}

class GithubError extends Error {}

async function api<T>(path: string, signal?: AbortSignal): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API}${path}`, { headers: { Accept: "application/vnd.github+json" }, signal });
  } catch (e) {
    if ((e as Error).name === "AbortError") throw e;
    throw new GithubError("GameDeck couldn't reach GitHub. Check your internet connection and try again.");
  }
  const remaining = Number(res.headers.get("x-ratelimit-remaining"));
  const limit = Number(res.headers.get("x-ratelimit-limit"));
  const reset = Number(res.headers.get("x-ratelimit-reset"));
  if (Number.isFinite(remaining) && res.headers.get("x-ratelimit-remaining") !== null) quota = { remaining, limit: limit || 60, resetAt: reset * 1000 };
  if (res.status === 404) throw new GithubError("404");
  if ((res.status === 403 || res.status === 429) && quota?.remaining === 0) {
    const mins = Math.max(1, Math.ceil((quota.resetAt - Date.now()) / 60000));
    throw new GithubError(`GitHub limits how often it can be asked without signing in (${quota.limit} requests an hour from your network). Try again in about ${mins} minute${mins === 1 ? "" : "s"}.`);
  }
  if (!res.ok) throw new GithubError(`GitHub answered with an error (${res.status}). Try again later.`);
  return (await res.json()) as T;
}

async function raw(owner: string, repo: string, ref: string, path: string, signal?: AbortSignal): Promise<Uint8Array> {
  const url = `${RAW}/${owner}/${repo}/${encodeURIComponent(ref)}/${path.split("/").map(encodeURIComponent).join("/")}`;
  let res: Response;
  try {
    res = await fetch(url, { signal });
  } catch (e) {
    if ((e as Error).name === "AbortError") throw e;
    throw new GithubError(`Couldn't download ${path} from GitHub. Check your internet connection and try again.`);
  }
  if (!res.ok) throw new GithubError(`Couldn't download ${path} from GitHub (${res.status}).`);
  return new Uint8Array(await res.arrayBuffer());
}

type ApiRepo = {
  name: string;
  full_name: string;
  html_url: string;
  description: string | null;
  homepage: string | null;
  topics?: string[];
  language: string | null;
  has_pages: boolean;
  default_branch: string;
  stargazers_count: number;
  forks_count: number;
  archived: boolean;
  fork: boolean;
  created_at: string;
  pushed_at: string;
  license: { spdx_id: string | null } | null;
  owner: { login: string; html_url: string };
};
type ApiBranch = { name: string; commit: { sha: string } };
type ApiTree = { tree: { path: string; type: "blob" | "tree" | "commit"; size?: number }[]; truncated: boolean };
type ApiRelease = { tag_name: string; name: string | null; published_at: string | null; draft: boolean; prerelease: boolean; html_url: string; body: string | null; assets: { name: string; size: number; browser_download_url: string }[] };

export type Inspection = { draft: Draft; classification: Classification };

/**
 * Looks up a repository: details, file list and (when needed) releases. Uses 3 to 6 GitHub
 * requests and downloads only the README and up to three README images.
 */
export async function inspectGithub(input: string, onStep: (step: string) => void, signal?: AbortSignal): Promise<Inspection> {
  const parsed = parseGithubInput(input);
  if (!parsed) throw new GithubError("That doesn't look like a GitHub repository link. Paste something like https://github.com/owner/game.");
  const { owner, repo } = parsed;

  onStep("Looking up the repository");
  let info: ApiRepo;
  try {
    info = await api<ApiRepo>(`/repos/${owner}/${repo}`, signal);
  } catch (e) {
    if ((e as Error).message === "404") throw new GithubError(`GitHub has no public repository called ${owner}/${repo}. Check the link; private repositories can't be added.`);
    throw e;
  }
  const o = info.owner.login;
  const r = info.name;

  onStep("Reading the list of files");
  const branches = await api<ApiBranch[]>(`/repos/${o}/${r}/branches?per_page=100`, signal);
  const sha = new Map(branches.map((b) => [b.name, b.commit.sha]));
  if (!sha.has(info.default_branch)) {
    const b = await api<ApiBranch>(`/repos/${o}/${r}/branches/${encodeURIComponent(info.default_branch)}`, signal);
    sha.set(b.name, b.commit.sha);
  }
  const refs = parsed.ref ? [parsed.ref] : [...new Set([info.default_branch, ...(sha.has("gh-pages") ? ["gh-pages"] : [])])];
  // A link to a folder (…/tree/<branch>/<folder>) makes that folder the game's root.
  const prefix = parsed.path ?? "";
  const join = (p: string) => (prefix ? `${prefix}/${p}` : p);
  const full: Record<string, { path: string; size?: number }[]> = {};
  const trees: Record<string, { path: string; size?: number }[]> = {};
  const warnings: string[] = [];
  for (const ref of refs) {
    const commit = sha.get(ref) ?? ref;
    let tree: ApiTree;
    try {
      tree = await api<ApiTree>(`/repos/${o}/${r}/git/trees/${encodeURIComponent(commit)}?recursive=1`, signal);
    } catch (e) {
      if ((e as Error).message === "404") throw new GithubError(`The repository has no branch or tag called “${ref}”.`);
      throw e;
    }
    if (tree.truncated) warnings.push(`The repository is very large, so GitHub listed only some of its files on ${ref}.`);
    const blobs = tree.tree.filter((t) => t.type === "blob").map((t) => ({ path: t.path, size: t.size }));
    full[ref] = blobs;
    trees[ref] = prefix ? blobs.filter((b) => b.path.startsWith(`${prefix}/`)).map((b) => ({ path: b.path.slice(prefix.length + 1), size: b.size })) : blobs;
    if (prefix && !trees[ref].length) throw new GithubError(`There's no folder called “${prefix}” on ${ref}.`);
  }
  const defaultRef = parsed.ref ?? info.default_branch;
  const defaultTree = full[defaultRef] ?? [];
  const defaultSha = sha.get(defaultRef) ?? defaultRef;

  const readmePath = defaultTree.map((f) => f.path).find((p) => /^readme(\.(md|markdown|txt))?$/i.test(p));
  const ref: RepoRef = { owner: o, repo: r, branch: defaultSha, readmePath };
  const readme = readmePath ? parseReadmeWith(new TextDecoder().decode(await raw(o, r, defaultSha, readmePath, signal)), ref, (html) => sanitizeReadmeHtml(html, ref)) : null;

  const allPaths = Object.values(trees).flat().map((f) => f.path);
  const hasStaticBuild = Object.values(trees).some((t) => findStaticBuild(t.map((f) => f.path)));
  const romInTree = allPaths.some((p) => ROM_EXT.has(extOf(p)));
  const topics = info.topics ?? [];
  let releases: ReleaseInfo[] = [];
  if (!hasStaticBuild || romInTree || topics.some((t) => /^(nes|gameboy|game-boy|gbc|gbdk|homebrew|nes-homebrew|gb-homebrew)$/i.test(t))) {
    onStep("Checking releases");
    const list = await api<ApiRelease[]>(`/repos/${o}/${r}/releases?per_page=10`, signal);
    releases = list
      .filter((x) => !x.draft)
      .map((x) => ({ tag: x.tag_name, name: x.name, publishedAt: x.published_at, body: "", url: x.html_url, assets: x.assets.map((a) => ({ name: a.name, size: a.size, url: a.browser_download_url })) }));
  }

  onStep("Finding a playable build");
  const classification = classifyRepository({
    name: r,
    description: info.description,
    topics,
    language: info.language,
    homepage: info.homepage,
    hasPages: info.has_pages,
    defaultBranch: defaultRef,
    trees,
    releases,
    readme: readme?.html ?? null,
  });
  if (classification.unsupportedReason || !classification.build) {
    throw new GithubError(`${o}/${r} can't be played in GameDeck: ${classification.unsupportedReason ?? "no playable build was found."}`);
  }

  const build = classification.build;
  let plan: GithubPlan;
  let entry: string;
  let entryOptions: string[];
  let versionLabel: string;
  let versionRef: string | null;
  if (build.type === "html5") {
    const commit = sha.get(build.ref) ?? build.ref;
    const files = (trees[build.ref] ?? []).filter((f) => (!build.path || f.path.startsWith(`${build.path}/`)) && !JUNK.test(f.path) && !NOT_RUNTIME.test(f.path));
    const rel = (p: string) => (build.path ? p.slice(build.path.length + 1) : p);
    plan = { owner: o, repo: r, commit, kind: "files", files: files.map((f) => ({ path: join(f.path), size: f.size ?? 0 })), base: join(build.path).replace(/\/$/, "") };
    entry = build.entry;
    entryOptions = entryCandidates(files.map((f) => rel(f.path)));
    if (!entryOptions.includes(entry)) entryOptions.unshift(entry);
    versionLabel = commit.slice(0, 7);
    versionRef = build.ref;
  } else if (build.source === "repo") {
    const commit = sha.get(build.ref) ?? build.ref;
    const size = (trees[build.ref] ?? []).find((f) => f.path === build.path)?.size ?? 0;
    plan = { owner: o, repo: r, commit, kind: "rom", files: [{ path: join(build.path), size }], base: "" };
    entry = build.path;
    entryOptions = [build.path];
    versionLabel = commit.slice(0, 7);
    versionRef = build.ref;
  } else {
    // GitHub doesn't let web pages download release files directly; use a copy committed to the repository if there is one.
    const name = build.asset.toLowerCase();
    const inTree = Object.entries(trees)
      .flatMap(([treeRef, files]) => files.map((f) => ({ ref: treeRef, ...f })))
      .find((f) => f.path.split("/").pop()?.toLowerCase() === name);
    const asset = releases.find((x) => x.tag === build.tag)?.assets.find((a) => a.name === build.asset);
    if (inTree) {
      const commit = sha.get(inTree.ref) ?? inTree.ref;
      plan = { owner: o, repo: r, commit, kind: "rom", files: [{ path: join(inTree.path), size: inTree.size ?? 0 }], base: "" };
      entry = inTree.path;
      versionLabel = commit.slice(0, 7);
      versionRef = inTree.ref;
    } else {
      plan = {
        owner: o,
        repo: r,
        commit: defaultSha,
        kind: "release-rom",
        files: [],
        base: "",
        release: { tag: build.tag, asset: build.asset, size: asset?.size ?? 0, pageUrl: `https://github.com/${o}/${r}/releases/tag/${encodeURIComponent(build.tag)}` },
      };
      entry = build.asset;
      versionLabel = build.tag;
      versionRef = build.tag;
    }
    entryOptions = [entry];
  }
  const totalBytes = plan.files.reduce((s, f) => s + f.size, 0) || plan.release?.size || 0;
  if (plan.files.length > MAX_GAME_FILES) throw new GithubError(`This build has ${plan.files.length.toLocaleString()} files. Games added to GameDeck can have up to ${MAX_GAME_FILES.toLocaleString()}.`);
  if (totalBytes > MAX_GAME_BYTES) throw new GithubError(`This build is ${Math.round(totalBytes / 1e6)} MB. Games added to GameDeck can be up to ${Math.round(MAX_GAME_BYTES / 1e6)} MB.`);

  const images = await readmeImages(readme?.images ?? [], o, r, signal, onStep);

  const title = pickTitle(r, readme?.title ?? null, info.description);
  const description = cleanDescription(info.description);
  const repeatsTitle = description && description.toLowerCase().replace(/[^a-z0-9]/g, "") === title.toLowerCase().replace(/[^a-z0-9]/g, "");
  const shortDescription = !description || repeatsTitle ? cleanDescription(readme?.summary ?? "") : description;
  const text = `${info.description ?? ""} ${readme?.summary ?? ""}`;
  const adapter = classification.adapter;
  const controls: Controls = classification.kind === "retro" ? (EMULATOR_CONTROLS[adapter] as Controls) : readme?.controls.length ? { source: "readme", items: readme.controls } : null;
  const draft: Draft = {
    source: "github",
    sourceLabel: `${o}/${r}`,
    kind: classification.kind ?? "html5",
    platform: classification.platform ?? "web",
    engine: classification.adapter === "unity-webgl" ? "unity" : null,
    title,
    shortDescription,
    developer: o,
    developerUrl: info.owner.html_url,
    genres: guessGenres(topics, `${r} ${text}`),
    tags: deriveTags(topics, classification.kind === "retro" ? ["Homebrew"] : classification.adapter === "unity-webgl" ? ["Unity"] : []),
    descriptionHtml: readme?.html ?? (shortDescription ? textToHtml(shortDescription) : ""),
    entry,
    entryOptions,
    files: [],
    images,
    controls,
    compat: browserCompatFor(adapter, { text, topics }),
    license: { spdx: null, name: null, note: null, text: null },
    attribution: [`"${title}" by ${o}`, `Source: ${info.html_url}`, "Store text and images are taken from the repository's README and files."].join(" · "),
    repo: {
      fullName: info.full_name,
      url: info.html_url,
      homepage: info.homepage || null,
      stars: info.stargazers_count,
      forks: info.forks_count,
      archived: info.archived,
      createdAt: info.created_at,
      pushedAt: info.pushed_at,
      syncedAt: new Date().toISOString(),
      language: info.language,
    },
    version: { label: versionLabel, ref: versionRef, commit: plan.kind === "release-rom" ? null : plan.commit, source: plan.kind === "release-rom" ? "release" : "branch" },
    releases: releases.slice(0, 5).map((x) => ({ tag: x.tag, name: x.name, publishedAt: x.publishedAt })),
    warnings: [...warnings, ...(classification.confidence < 0.3 ? ["GameDeck isn't sure this repository is a game. Check that it plays as expected."] : [])],
    totalBytes,
    plan,
  };
  return { draft, classification };
}

async function readmeImages(list: { url: string; alt: string }[], owner: string, repo: string, signal: AbortSignal | undefined, onStep: (s: string) => void) {
  const out: { src: string; caption: string }[] = [];
  const candidates = list.filter((i) => i.url.startsWith(`${RAW}/${owner}/${repo}/`)).slice(0, 3);
  if (candidates.length) onStep("Getting screenshots from the README");
  for (const img of candidates) {
    try {
      const res = await fetch(img.url, { signal });
      if (!res.ok) continue;
      const blob = await res.blob();
      if (blob.size > 3 * 1024 * 1024 || !/^image\/(png|jpeg|gif|webp|avif)$/.test(blob.type || mimeFromUrl(img.url))) continue;
      out.push({ src: await blobToDataUrl(blob.type ? blob : new Blob([blob], { type: mimeFromUrl(img.url) })), caption: `From the ${owner}/${repo} README${img.alt ? ` (“${img.alt}”)` : ""}` });
    } catch (e) {
      if ((e as Error).name === "AbortError") throw e;
    }
  }
  return out;
}

function mimeFromUrl(u: string) {
  const e = extOf(u.split("?")[0]);
  return e === "jpg" || e === "jpeg" ? "image/jpeg" : e ? `image/${e}` : "";
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

/** Downloads the files of an inspected repository, `concurrency` at a time. */
export async function downloadGithub(draft: Draft, onProgress: (done: number, total: number) => void, signal?: AbortSignal, onUnpack?: (file: string) => void): Promise<Draft> {
  const plan = draft.plan;
  if (!plan || plan.kind === "release-rom") throw new Error("Nothing to download.");
  const total = plan.files.reduce((s, f) => s + f.size, 0);
  let done = 0;
  const results: UserFile[] = new Array(plan.files.length);
  let next = 0;
  const worker = async () => {
    while (next < plan.files.length) {
      const i = next++;
      const f = plan.files[i];
      const bytes = await raw(plan.owner, plan.repo, plan.commit, f.path, signal);
      if (bytes.length < 200 && new TextDecoder().decode(bytes).startsWith("version https://git-lfs.github.com/spec/")) {
        throw new GithubError(`${f.path} is stored with Git LFS, which GameDeck can't download from a web page. Download the game from GitHub and add it from your computer instead.`);
      }
      results[i] = { path: plan.base ? f.path.slice(plan.base.length + 1) : f.path, bytes };
      done += f.size || bytes.length;
      onProgress(done, total);
    }
  };
  await Promise.all(Array.from({ length: Math.min(6, plan.files.length) }, worker));
  if (plan.kind === "rom") {
    const rom = results[0];
    const system = detectRomSystem(rom.bytes);
    const check = system ? validateRom(system, rom.bytes) : { ok: false, reason: "it isn't a NES or Game Boy ROM" };
    if (!check.ok) throw new GithubError(`The ROM in this repository can't run here: ${check.reason}.`);
    return { ...draft, files: [rom], entry: rom.path, entryOptions: [rom.path], platform: check.cgbOnly ? "gbc" : (system ?? draft.platform), totalBytes: rom.bytes.length };
  }
  if (draft.engine === "unity") await unpackUnityFiles(results, onUnpack);
  return { ...draft, files: results, totalBytes: results.reduce((s, f) => s + f.bytes.length, 0) };
}

/** For games whose ROM is only in a GitHub release: the person downloads it and picks the file. */
export async function attachReleaseRom(draft: Draft, file: File): Promise<Draft> {
  if (file.size > MAX_ROM_BYTES) throw new Error("That file is too big to be a NES or Game Boy ROM.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const system = detectRomSystem(bytes);
  if (!system) throw new Error(`${file.name} isn't a NES, Game Boy or Game Boy Color ROM.`);
  const check = validateRom(system, bytes);
  if (!check.ok) throw new Error(`${file.name} can't run here: ${check.reason}.`);
  const expected = draft.plan?.release;
  const warnings = [...draft.warnings];
  if (expected && file.name.toLowerCase() !== expected.asset.toLowerCase()) warnings.push(`You chose ${file.name}; the release file is called ${expected.asset}. Make sure it's the right game.`);
  return { ...draft, files: [{ path: file.name, bytes }], entry: file.name, entryOptions: [file.name], platform: check.cgbOnly ? "gbc" : system, totalBytes: bytes.length, warnings };
}

/* ───────────────────────── README HTML sanitizer ───────────────────────── */

const ALLOWED = new Set(["H2", "H3", "H4", "H5", "H6", "P", "BR", "HR", "BLOCKQUOTE", "PRE", "CODE", "UL", "OL", "LI", "STRONG", "EM", "B", "I", "DEL", "A", "TABLE", "THEAD", "TBODY", "TR", "TH", "TD", "DETAILS", "SUMMARY", "KBD", "SUP", "SUB"]);
const DROP = new Set(["SCRIPT", "STYLE", "IFRAME", "FRAME", "OBJECT", "EMBED", "NOSCRIPT", "TEMPLATE", "FORM", "INPUT", "BUTTON", "TEXTAREA", "SELECT", "SVG", "MATH", "IMG", "PICTURE", "VIDEO", "AUDIO", "SOURCE", "LINK", "META", "BASE", "TITLE", "HEAD"]);

/**
 * Keeps only plain formatting and links from rendered README HTML. Images are dropped: this file can't load
 * pictures from other websites, and README screenshots are downloaded into the gallery instead.
 */
export function sanitizeReadmeHtml(html: string, ref: RepoRef): string {
  const doc = new DOMParser().parseFromString(`<!doctype html><body>${html}</body>`, "text/html");
  const walk = (parent: Element) => {
    for (const child of [...parent.childNodes]) {
      if (child.nodeType === Node.COMMENT_NODE) {
        child.remove();
        continue;
      }
      if (child.nodeType !== Node.ELEMENT_NODE) continue;
      let el = child as Element;
      if (DROP.has(el.tagName)) {
        el.remove();
        continue;
      }
      if (el.tagName === "H1") {
        const h2 = doc.createElement("h2");
        h2.append(...el.childNodes);
        el.replaceWith(h2);
        el = h2;
      }
      walk(el);
      if (!ALLOWED.has(el.tagName)) {
        el.replaceWith(...el.childNodes);
        continue;
      }
      for (const attr of [...el.attributes]) {
        const keep = (el.tagName === "A" && (attr.name === "href" || attr.name === "title")) || ((el.tagName === "TH" || el.tagName === "TD") && attr.name === "align" && /^(left|right|center)$/i.test(attr.value));
        if (!keep) el.removeAttribute(attr.name);
      }
      if (el.tagName === "A") {
        const href = el.getAttribute("href");
        const resolved = href ? resolveLink(href, ref) : undefined;
        if (resolved && /^(https?:|mailto:)/i.test(resolved)) el.setAttribute("href", resolved);
        else el.removeAttribute("href");
        el.setAttribute("rel", "noopener noreferrer nofollow");
        el.setAttribute("target", "_blank");
      }
    }
  };
  walk(doc.body);
  return doc.body.innerHTML.trim();
}
