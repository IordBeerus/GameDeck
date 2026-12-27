import { handle } from "@/server/api";
import { listScreenshots, shareScreenshot } from "@/server/modules/community";
import { HttpError, requireViewer } from "@/server/session";

export const GET = handle(async (req: Request) => {
  const p = new URL(req.url).searchParams;
  return listScreenshots({ gameId: p.get("gameId") ?? undefined, userId: p.get("userId") ?? undefined, page: Number(p.get("page") ?? 1) });
});

/** Multipart upload (file) or JSON with a data URL captured from the player. */
export const POST = handle(async (req: Request) => {
  const v = await requireViewer();
  const type = req.headers.get("content-type") ?? "";
  let gameId = "";
  let caption = "";
  let buf: Buffer;
  if (type.includes("multipart/form-data")) {
    const form = await req.formData();
    gameId = String(form.get("gameId") ?? "");
    caption = String(form.get("caption") ?? "");
    const file = form.get("file");
    if (!(file instanceof File)) throw new HttpError(400, "Choose an image to upload.");
    buf = Buffer.from(await file.arrayBuffer());
  } else {
    const json = await req.json();
    gameId = String(json.gameId ?? "");
    caption = String(json.caption ?? "");
    const m = String(json.dataUrl ?? "").match(/^data:image\/(png|jpeg|webp);base64,(.+)$/);
    if (!m) throw new HttpError(400, "Invalid screenshot data.");
    buf = Buffer.from(m[2], "base64");
  }
  if (!gameId) throw new HttpError(400, "Missing game.");
  const row = await shareScreenshot(v, gameId, buf, caption);
  return { id: row.id, url: row.filePath };
});
