import { z } from "zod";
import { body, handle } from "@/server/api";
import { addToWishlist, getWishlist, removeFromWishlist } from "@/server/modules/library";
import { requireViewer } from "@/server/session";

const G = z.object({ gameId: z.string().min(1) });
export const GET = handle(async (req: Request) => {
  const v = await requireViewer();
  const p = new URL(req.url).searchParams;
  return { items: await getWishlist(v.id, { sort: (p.get("sort") as "position") ?? "position", genre: p.get("genre") ?? undefined }) };
});
export const POST = handle(async (req: Request) => addToWishlist((await requireViewer()).id, (await body(req, G)).gameId));
export const DELETE = handle(async (req: Request) => removeFromWishlist((await requireViewer()).id, (await body(req, G)).gameId));
