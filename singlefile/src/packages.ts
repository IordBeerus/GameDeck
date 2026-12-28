/**
 * Game packages are embedded as base64 gzip in <script type="application/octet-stream" id="gd-pkg-…">.
 * Format (after gunzip): uint32 LE header length, JSON header, then the files' bytes back to back.
 */
export type FileRow = [path: string, mime: string, offset: number, length: number];
export type Unpacked = {
  buffer: ArrayBuffer;
  entry: string;
  files: FileRow[];
  aliases: Record<string, string>;
  aliasPrefixes: [string, string][];
};

declare const __BOOT_JS__: string;
declare const __ALLOW_EXTERNAL__: boolean;
export const BOOT_JS = __BOOT_JS__;
/** True when the file was built with --allow-external (hosted edition, games may use the web). */
export const ALLOW_EXTERNAL = typeof __ALLOW_EXTERNAL__ !== "undefined" && __ALLOW_EXTERNAL__;

const cache = new Map<string, Promise<Unpacked>>();

/* Games the person added are stored in IndexedDB (see usergames.ts), uncompressed, in the same layout. */
type UserLoader = (id: string) => Promise<ArrayBuffer>;
let userLoader: UserLoader | null = null;
export function setUserPackageLoader(fn: UserLoader) {
  userLoader = fn;
}
export function forgetPackage(id: string) {
  cache.delete(id);
}

/**
 * Reads the header and file table of an unpacked package. The buffer is used as is (no copy, which
 * matters for large added games): file offsets are shifted past the header instead.
 */
export function parsePacked(raw: ArrayBuffer): Unpacked {
  const view = new DataView(raw);
  const headerLen = view.getUint32(0, true);
  const header = JSON.parse(new TextDecoder().decode(new Uint8Array(raw, 4, headerLen))) as Omit<Unpacked, "buffer">;
  const bodyStart = 4 + headerLen;
  return {
    buffer: raw,
    entry: header.entry,
    files: header.files.map(([p, m, o, l]) => [p, m, o + bodyStart, l] as FileRow),
    aliases: header.aliases ?? {},
    aliasPrefixes: header.aliasPrefixes ?? [],
  };
}

export const canUnpack = typeof DecompressionStream !== "undefined";

function base64ToBytes(b64: string): Uint8Array {
  const clean = b64.replace(/\s+/g, "");
  const U8 = Uint8Array as unknown as { fromBase64?: (s: string) => Uint8Array };
  if (typeof U8.fromBase64 === "function") return U8.fromBase64(clean);
  const bin = atob(clean);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function gunzip(bytes: Uint8Array, onProgress?: (done: number) => void): Promise<ArrayBuffer> {
  const stream = new Blob([bytes as Uint8Array<ArrayBuffer>]).stream().pipeThrough(new DecompressionStream("gzip"));
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    total += value.length;
    onProgress?.(total);
  }
  const out = new Uint8Array(total);
  let o = 0;
  for (const c of chunks) {
    out.set(c, o);
    o += c.length;
  }
  return out.buffer;
}

export function unpack(id: string, onProgress?: (done: number) => void): Promise<Unpacked> {
  const hit = cache.get(id);
  if (hit) return hit;
  const p = (async () => {
    if (id.startsWith("user-")) {
      if (!userLoader) throw new Error("Added games aren't available in this browser.");
      const raw = await userLoader(id);
      onProgress?.(raw.byteLength);
      return parsePacked(raw);
    }
    if (!canUnpack) throw new Error("This browser can't unpack games. Use a current version of Chrome, Edge, Firefox or Safari.");
    const el = document.getElementById(`gd-pkg-${id}`);
    if (!el?.textContent) throw new Error("This game's files are missing from this copy of GameDeck.html.");
    // Yield so the loading screen can paint before the heavy work.
    await new Promise((r) => setTimeout(r, 30));
    return parsePacked(await gunzip(base64ToBytes(el.textContent), onProgress));
  })();
  cache.set(id, p);
  p.catch(() => cache.delete(id));
  return p;
}

/** Merges the shared emulator files into a retro game's package. */
export async function unpackForGame(id: string, retro: boolean, onProgress?: (done: number) => void): Promise<Unpacked> {
  const game = await unpack(id, onProgress);
  if (!retro) return game;
  const emu = await unpack("emulators");
  const a = new Uint8Array(game.buffer);
  const b = new Uint8Array(emu.buffer);
  const merged = new Uint8Array(a.length + b.length);
  merged.set(a, 0);
  merged.set(b, a.length);
  return {
    ...game,
    buffer: merged.buffer,
    files: [...game.files, ...emu.files.map(([p, m, o, l]) => [p, m, o + a.length, l] as FileRow)],
  };
}

export function bootDocument() {
  // The frame inherits this page's policy: an offline build blocks every outside connection, while a
  // hosted build (--allow-external) permits https so games with external scripts can load. Games never
  // reach GitHub for adding games.
  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="connect-src blob: data: https:"><meta name="viewport" content="width=device-width,initial-scale=1"><script>${BOOT_JS.replace(/<\/script/gi, "<\\/script")}</script></head><body style="margin:0;background:#000"></body></html>`;
}
