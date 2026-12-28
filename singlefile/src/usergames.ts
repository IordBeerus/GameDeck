/**
 * Games the person adds (from their computer or a GitHub link) are kept in this browser's IndexedDB,
 * never inside GameDeck.html. Each game is two records: its catalog entry (with cover images as data URLs)
 * and its files, packed in the same layout as the built-in games so the player treats them the same way.
 * If IndexedDB is unavailable (some private modes), games are kept in memory until the tab closes.
 */
import { zipSync } from "fflate";
import { BY_SLUG, setUserGames, type Game, type Shot } from "./data";
import { mimeOf } from "./mime";
import { forgetPackage, parsePacked, setUserPackageLoader } from "./packages";
import { slugify } from "@/server/modules/metadata/build";

/** `mime` overrides the type picked from the file name (used for Unity files GameDeck unpacked). */
export type UserFile = { path: string; bytes: Uint8Array; mime?: string };
type GameRecord = { id: string; schema: 1; game: Game; images: Record<string, string> };
/**
 * A game's packed files are stored in chunks of up to CHUNK_BYTES: browsers refuse a single very large
 * Blob (Chrome fails at around 500 MB), but take many smaller ones. The files store holds one record
 * `{id, chunks, size}` and chunk records `{id: "<id>#<n>", part}`. A part is a Blob (which the browser can
 * keep on disk) or, where Blobs can't be stored, an ArrayBuffer. Games saved before chunking have
 * `{id, packed}`.
 */
type FilesRecord = { id: string; chunks: number; size: number } | { id: string; packed: Blob | ArrayBuffer };
type ChunkRecord = { id: string; part: Blob | ArrayBuffer };
const CHUNK_BYTES = 64 * 1024 * 1024;
const chunkKey = (id: string, n: number) => `${id}#${n}`;

const DB_NAME = "gamedeck-offline";
export const MAX_GAME_BYTES = 700_000_000;
/** Above this, the add page warns that saving and starting take a while and need plenty of memory. */
export const LARGE_GAME_BYTES = 300_000_000;
export const MAX_GAME_FILES = 5000;
export const MAX_SCREENSHOTS = 8;

const memory = { games: new Map<string, GameRecord>(), files: new Map<string, FilesRecord | ChunkRecord>() };
let mode: "indexeddb" | "memory" = "memory";
export const storageMode = () => mode;

let dbPromise: Promise<IDBDatabase | null> | null = null;
function openDb(): Promise<IDBDatabase | null> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve) => {
    let settled = false;
    const done = (db: IDBDatabase | null) => {
      if (settled) return;
      settled = true;
      mode = db ? "indexeddb" : "memory";
      resolve(db);
    };
    const timer = window.setTimeout(() => done(null), 4000);
    try {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains("games")) db.createObjectStore("games", { keyPath: "id" });
        if (!db.objectStoreNames.contains("files")) db.createObjectStore("files", { keyPath: "id" });
      };
      req.onsuccess = () => {
        window.clearTimeout(timer);
        const db = req.result;
        db.onversionchange = () => db.close();
        done(db);
      };
      req.onerror = () => {
        window.clearTimeout(timer);
        done(null);
      };
      req.onblocked = () => {
        window.clearTimeout(timer);
        done(null);
      };
    } catch {
      window.clearTimeout(timer);
      done(null);
    }
  });
  return dbPromise;
}

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("Storage error"));
  });
}

function quotaMessage(err: unknown) {
  const name = (err as DOMException)?.name;
  if (name === "QuotaExceededError") return "This browser has no room left for GameDeck. Remove some added games or free up disk space, then try again.";
  return `This browser couldn't save the game (${(err as Error)?.message ?? "storage error"}).`;
}

async function putRecords(game: GameRecord | null, files: (FilesRecord | ChunkRecord)[]) {
  const db = await openDb();
  if (!db) {
    if (game) memory.games.set(game.id, game);
    for (const f of files) memory.files.set(f.id, f);
    return;
  }
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(["games", "files"], "readwrite");
    try {
      if (game) tx.objectStore("games").put(game);
      for (const f of files) tx.objectStore("files").put(f);
    } catch (err) {
      reject(err); // e.g. DataCloneError when Blobs can't be stored
      return;
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("Storage error"));
    tx.onabort = () => reject(tx.error ?? new Error("Storage error"));
  });
}

/** Writes packed files chunk by chunk, each in its own transaction so the browser can let go of it. */
async function putFiles(id: string, parts: Uint8Array[], size: number, onProgress?: (done: number, total: number) => void) {
  let asBuffers = false;
  let n = 0;
  let done = 0;
  for (const chunk of chunksOf(parts, size)) {
    const bytes = chunk.buffer as ArrayBuffer;
    try {
      await putRecords(null, [{ id: chunkKey(id, n), part: asBuffers ? bytes : new Blob([bytes]) }]);
    } catch (err) {
      if (asBuffers || (err as DOMException)?.name !== "DataCloneError") throw err;
      asBuffers = true; // this browser can't store Blobs in IndexedDB
      await putRecords(null, [{ id: chunkKey(id, n), part: bytes }]);
    }
    n++;
    done += chunk.length;
    onProgress?.(done, size);
  }
  return { id, chunks: n, size } satisfies FilesRecord;
}

async function deleteFiles(db: IDBDatabase | null, ids: string[]) {
  if (!db) {
    for (const key of [...memory.files.keys()]) if (ids.some((id) => key === id || key.startsWith(`${id}#`))) memory.files.delete(key);
    return;
  }
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(["games", "files"], "readwrite");
    for (const id of ids) {
      tx.objectStore("games").delete(id);
      tx.objectStore("files").delete(id);
      tx.objectStore("files").delete(IDBKeyRange.bound(`${id}#`, `${id}#\uffff`));
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("Storage error"));
  });
}

async function allGameRecords(): Promise<GameRecord[]> {
  const db = await openDb();
  if (!db) return [...memory.games.values()];
  try {
    return await request(db.transaction("games").objectStore("games").getAll() as IDBRequest<GameRecord[]>);
  } catch {
    return [];
  }
}

async function getGameRecord(id: string): Promise<GameRecord | null> {
  const db = await openDb();
  if (!db) return memory.games.get(id) ?? null;
  return ((await request(db.transaction("games").objectStore("games").get(id))) as GameRecord | undefined) ?? null;
}

async function getFileRecord<T>(db: IDBDatabase | null, key: string): Promise<T | undefined> {
  if (!db) return memory.files.get(key) as T | undefined;
  return (await request(db.transaction("files").objectStore("files").get(key))) as T | undefined;
}

const MISSING = "This game's files aren't in this browser any more. Remove it and add it again.";

async function getPacked(id: string): Promise<ArrayBuffer> {
  const db = await openDb();
  const rec = await getFileRecord<FilesRecord>(db, id);
  if (!rec) throw new Error(MISSING);
  if ("packed" in rec) return rec.packed instanceof Blob ? await rec.packed.arrayBuffer() : rec.packed;
  const out = new Uint8Array(rec.size);
  let offset = 0;
  for (let n = 0; n < rec.chunks; n++) {
    const chunk = await getFileRecord<ChunkRecord>(db, chunkKey(id, n));
    if (!chunk) throw new Error(MISSING);
    const bytes = new Uint8Array(chunk.part instanceof Blob ? await chunk.part.arrayBuffer() : chunk.part);
    out.set(bytes, offset);
    offset += bytes.length;
  }
  if (offset !== rec.size) throw new Error(MISSING);
  return out.buffer;
}

setUserPackageLoader(getPacked);

/** Loads every added game into the catalog. Call once before the first render and after each change. */
export async function loadUserGames() {
  const records = (await allGameRecords()).filter((r) => r?.schema === 1 && r.game?.userAdded);
  records.sort((a, b) => a.game.userAdded!.addedAt.localeCompare(b.game.userAdded!.addedAt));
  const images: Record<string, string> = {};
  for (const r of records) Object.assign(images, r.images);
  setUserGames(
    records.map((r) => r.game),
    images,
  );
}

/**
 * Lays files out as the player reads them: uint32 header length, JSON header, then the bytes. Returns the
 * pieces rather than one buffer, so a large game isn't copied into another big buffer while it's saved.
 */
export function packFiles(entry: string, files: UserFile[]) {
  const rows: [string, string, number, number][] = [];
  let offset = 0;
  for (const f of files) {
    rows.push([f.path, f.mime ?? mimeOf(f.path), offset, f.bytes.length]);
    offset += f.bytes.length;
  }
  const header = new TextEncoder().encode(JSON.stringify({ entry, files: rows, aliases: {}, aliasPrefixes: [] }));
  const len = new Uint8Array(4);
  new DataView(len.buffer).setUint32(0, header.length, true);
  return { parts: [len, header, ...files.map((f) => f.bytes)], size: 4 + header.length + offset, rawBytes: offset, fileCount: files.length };
}

/** Cuts the pieces into chunks of CHUNK_BYTES (the last one shorter), each in a buffer of its own. */
function* chunksOf(parts: Uint8Array[], size: number) {
  let remaining = size;
  let chunk = new Uint8Array(Math.min(CHUNK_BYTES, remaining));
  let pos = 0;
  for (const p of parts) {
    let i = 0;
    while (i < p.length) {
      const n = Math.min(p.length - i, chunk.length - pos);
      chunk.set(p.subarray(i, i + n), pos);
      pos += n;
      i += n;
      if (pos === chunk.length) {
        yield chunk;
        remaining -= chunk.length;
        chunk = new Uint8Array(Math.min(CHUNK_BYTES, remaining));
        pos = 0;
      }
    }
  }
}

export function newUserId() {
  const rand = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID().replace(/-/g, "").slice(0, 12) : Math.random().toString(36).slice(2, 14);
  return `user-${rand}`;
}

/** A page address for a new game that doesn't clash with the built-in games or other added games. */
export function uniqueSlug(title: string, ownId?: string) {
  const base = slugify(title);
  let slug = base;
  for (let n = 2; ; n++) {
    const taken = BY_SLUG.get(slug);
    if (!taken || (ownId && taken.userAdded?.id === ownId)) return slug;
    slug = `${base}-${n}`;
  }
}

export type NewGame = { game: Game; entry: string; files: UserFile[]; images: string[] };

/** Saves a new game and adds it to the catalog. Returns the saved game. */
export async function addUserGame({ game, entry, files, images }: NewGame, onProgress?: (done: number, total: number) => void): Promise<Game> {
  const id = game.userAdded!.id;
  const { parts, size, rawBytes, fileCount } = packFiles(entry, files);
  if (rawBytes > MAX_GAME_BYTES) throw new Error(`This game is ${Math.round(rawBytes / 1e6)} MB. Games added to GameDeck can be up to ${Math.round(MAX_GAME_BYTES / 1e6)} MB.`);
  const imageMap: Record<string, string> = {};
  const shots: Shot[] = [];
  images.slice(0, MAX_SCREENSHOTS).forEach((src, i) => {
    const shotId = `${id}-${Date.now().toString(36)}-${i}`;
    imageMap[shotId] = src;
    shots.push({ id: shotId, caption: game.screenshots[i]?.caption ?? "", width: null, height: null });
  });
  const saved: Game = {
    ...game,
    slug: uniqueSlug(game.title),
    screenshots: shots,
    package: { id, rawBytes, packedBytes: size, fileCount, notes: game.package?.notes ?? [] },
  };
  const db = await openDb();
  try {
    const record = await putFiles(id, parts, size, onProgress);
    // The game's record goes in last, with the file index, so a game never points at files that aren't there.
    await putRecords({ id, schema: 1, game: saved, images: imageMap }, [record]);
  } catch (err) {
    await deleteFiles(db, [id]).catch(() => {});
    throw new Error(quotaMessage(err));
  }
  navigator.storage?.persist?.().catch(() => {});
  await loadUserGames();
  return saved;
}

export type GameEdits = Partial<Pick<Game, "title" | "shortDescription" | "developer" | "genres" | "tags" | "controls">>;

/** Changes an added game's details. Its page address stays the same so links and library entries keep working. */
export async function updateUserGame(id: string, edits: GameEdits) {
  const rec = await getGameRecord(id);
  if (!rec) throw new Error("This game isn't saved in this browser any more.");
  rec.game = { ...rec.game, ...edits };
  await putRecords(rec, []);
  await loadUserGames();
}

/** Adds a screenshot (a data URL) to an added game. With `cover`, it becomes the first image. */
export async function addUserScreenshot(id: string, dataUrl: string, caption: string, cover = true) {
  const rec = await getGameRecord(id);
  if (!rec) throw new Error("This game isn't saved in this browser any more.");
  const shotId = `${id}-${Date.now().toString(36)}`;
  rec.images[shotId] = dataUrl;
  const shot: Shot = { id: shotId, caption, width: null, height: null };
  let shots = cover ? [shot, ...rec.game.screenshots] : [...rec.game.screenshots, shot];
  if (shots.length > MAX_SCREENSHOTS) {
    for (const s of shots.slice(MAX_SCREENSHOTS)) delete rec.images[s.id];
    shots = shots.slice(0, MAX_SCREENSHOTS);
  }
  rec.game = { ...rec.game, screenshots: shots };
  await putRecords(rec, []);
  await loadUserGames();
}

export async function removeUserScreenshot(id: string, shotId: string) {
  const rec = await getGameRecord(id);
  if (!rec) return;
  delete rec.images[shotId];
  rec.game = { ...rec.game, screenshots: rec.game.screenshots.filter((s) => s.id !== shotId) };
  await putRecords(rec, []);
  await loadUserGames();
}

export async function deleteUserGames(ids: string[]) {
  const db = await openDb();
  if (!db) for (const id of ids) memory.games.delete(id);
  await deleteFiles(db, ids);
  ids.forEach(forgetPackage);
  await loadUserGames();
}

/** Space used by added games, in bytes (files plus cover images). */
export async function userGamesSize() {
  const records = await allGameRecords();
  let total = 0;
  for (const r of records) {
    total += r.game.package?.packedBytes ?? 0;
    for (const v of Object.values(r.images)) total += v.length;
  }
  return { count: records.length, bytes: total };
}

/** Name of the metadata file written into exported zips, read back when a zip is added. */
export const META_FILE = "gamedeck-game.json";
export type ExportMeta = {
  format: "gamedeck-game";
  version: 1;
  title: string;
  shortDescription: string;
  developer: string;
  genres: string[];
  kind: Game["kind"];
  platform: Game["platform"];
  engine?: "unity" | null;
  entry: string;
  source: { type: "file" | "github"; label: string; repo: string | null; commit: string | null; ref: string | null };
  license: { spdx: string | null; name: string | null };
};

/** A .zip of an added game's files (for a ROM game, just the ROM) with its details, to keep or move to another browser. */
export async function exportUserGame(game: Game): Promise<Blob> {
  const id = game.userAdded!.id;
  const p = parsePacked(await getPacked(id));
  const bytes = new Uint8Array(p.buffer);
  const out: Record<string, Uint8Array> = {};
  for (const [path, , offset, len] of p.files) {
    if (game.kind === "retro" && path === p.entry) continue; // the emulator page is rebuilt when the ROM is added again
    out[path] = bytes.slice(offset, offset + len);
  }
  const meta: ExportMeta = {
    format: "gamedeck-game",
    version: 1,
    title: game.title,
    shortDescription: game.shortDescription,
    developer: game.developer,
    genres: game.genres.map((g) => g.name),
    kind: game.kind,
    platform: game.platform,
    engine: game.adapter === "unity-webgl" ? "unity" : null,
    entry: p.entry,
    source: { type: game.userAdded!.source, label: game.userAdded!.sourceLabel, repo: game.repo.fullName || null, commit: game.version?.commit ?? null, ref: game.version?.ref ?? null },
    license: { spdx: game.license.spdx, name: game.license.name },
  };
  out[META_FILE] = new TextEncoder().encode(JSON.stringify(meta, null, 2));
  if (game.license.text && !Object.keys(out).some((k) => /^(licen[cs]e|copying)(\.|$)/i.test(k))) out["LICENSE.txt"] = new TextEncoder().encode(game.license.text);
  const zipped = zipSync(out, { level: 6 });
  return new Blob([zipped as Uint8Array<ArrayBuffer>], { type: "application/zip" });
}
