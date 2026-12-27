/**
 * Unity WebGL exports added in the browser. Builds made without "decompression fallback" ship Build/*.gz or
 * *.br files that a web server would send with a Content-Encoding header. GameDeck has no server, so it
 * unpacks them once when the game is added and serves the plain bytes under the same names.
 * `.unityweb` files are left alone: Unity's own loader unpacks those.
 */
import { gunzipSync } from "fflate";
import { unpackedMimeOf } from "./mime";
import type { UserFile } from "./usergames";

const COMPRESSED = /(^|\/)Build\/[^/]+\.(gz|br)$/i;

async function brotli(bytes: Uint8Array): Promise<Uint8Array> {
  try {
    // Some browsers can do this natively.
    const stream = new Blob([bytes as Uint8Array<ArrayBuffer>]).stream().pipeThrough(new DecompressionStream("brotli" as CompressionFormat));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  } catch {
    const { default: decode } = await import("brotli/decompress");
    return decode(bytes);
  }
}

/** True when a .gz/.br file already holds plain data (for example a game re-added from GameDeck's .zip download). */
function looksPlain(path: string, b: Uint8Array) {
  if (/\.wasm\.(gz|br)$/i.test(path)) return b[0] === 0x00 && b[1] === 0x61 && b[2] === 0x73 && b[3] === 0x6d;
  if (/\.data\.(gz|br)$/i.test(path)) return new TextDecoder().decode(b.subarray(0, 12)) === "UnityWebData";
  if (/\.js\.(gz|br)$/i.test(path)) {
    for (let i = 0; i < Math.min(b.length, 64); i++) if (b[i] < 9 || (b[i] > 13 && b[i] < 32)) return false;
    return true;
  }
  return false;
}

export async function unpackUnityFiles(files: UserFile[], onFile?: (path: string) => void): Promise<number> {
  let unpacked = 0;
  for (const f of files) {
    if (!COMPRESSED.test(f.path)) continue;
    f.mime = unpackedMimeOf(f.path);
    if (looksPlain(f.path, f.bytes)) continue;
    onFile?.(f.path);
    await new Promise((r) => setTimeout(r, 0)); // let progress paint
    try {
      if (/\.gz$/i.test(f.path)) {
        if (f.bytes[0] === 0x1f && f.bytes[1] === 0x8b) f.bytes = gunzipSync(f.bytes);
      } else {
        f.bytes = await brotli(f.bytes);
      }
      unpacked++;
    } catch {
      throw new Error(`${f.path.split("/").pop()} couldn't be unpacked. The file may be damaged; try exporting the Unity build again.`);
    }
  }
  return unpacked;
}

/** The game's name from a Unity template's loader config or page title. */
export function unityTitle(html: string): string | null {
  const product = html.match(/productName\s*:\s*["']([^"']{1,80})["']/)?.[1];
  if (product && !/^\{\{/.test(product)) return product.trim();
  const title = html.match(/<title[^>]*>([^<]{1,120})<\/title>/i)?.[1]?.replace(/^\s*Unity WebGL Player\s*\|\s*/i, "").trim();
  return title && !/^Unity WebGL Player$/i.test(title) ? title : null;
}

/** Unity builds made with multithreading need cross-origin isolation, which a file opened from disk can't have. */
export function usesThreads(files: UserFile[], html: string) {
  return files.some((f) => /(^|\/)Build\/[^/]+\.worker\.js(\.(gz|br|unityweb))?$/i.test(f.path)) || /workerUrl\s*:/.test(html);
}

export function lfsPointers(files: UserFile[]) {
  return files.filter((f) => f.bytes.length < 200 && new TextDecoder().decode(f.bytes.subarray(0, 60)).startsWith("version https://git-lfs.github.com/spec/")).map((f) => f.path);
}
