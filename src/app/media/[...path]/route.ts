import fs from "node:fs/promises";
import path from "node:path";
import { capturesDir, uploadsDir } from "@/server/env";

const TYPES: Record<string, string> = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp" };

/** Serves captured store screenshots and user uploads from STORAGE_DIR (images only). */
export async function GET(_req: Request, ctx: { params: Promise<{ path: string[] }> }) {
  const parts = (await ctx.params).path;
  const [bucket, ...rest] = parts;
  const base = bucket === "captures" ? capturesDir() : bucket === "uploads" ? uploadsDir() : null;
  if (!base || !rest.length) return new Response("Not found", { status: 404 });
  const file = path.normalize(path.join(/*turbopackIgnore: true*/ base, ...rest));
  const type = TYPES[path.extname(file).toLowerCase()];
  if (!file.startsWith(base + path.sep) || !type) return new Response("Not found", { status: 404 });
  try {
    const data = await fs.readFile(file);
    return new Response(new Uint8Array(data), {
      headers: { "Content-Type": type, "Cache-Control": "public, max-age=604800, immutable", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'" },
    });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}
