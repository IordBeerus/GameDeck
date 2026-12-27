import { z } from "zod";
import { body, handle } from "@/server/api";
import { addToLibrary, getLibrary, removeFromLibrary, type LibrarySort } from "@/server/modules/library";
import { requireViewer } from "@/server/session";

const G = z.object({ gameId: z.string().min(1) });

export const GET = handle(async (req: Request) => {
  const v = await requireViewer();
  const p = new URL(req.url).searchParams;
  return { items: await getLibrary(v.id, { sort: (p.get("sort") as LibrarySort) ?? "title", q: p.get("q") ?? undefined, favorites: p.get("favorites") === "1", collectionId: p.get("collection") ?? undefined, includeHidden: p.get("hidden") === "1" }) };
});
export const POST = handle(async (req: Request) => {
  const v = await requireViewer();
  const { gameId } = await body(req, G);
  return addToLibrary(v.id, gameId);
});
export const DELETE = handle(async (req: Request) => {
  const v = await requireViewer();
  const { gameId } = await body(req, G);
  return removeFromLibrary(v.id, gameId);
});
