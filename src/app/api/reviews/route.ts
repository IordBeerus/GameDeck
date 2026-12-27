import { z } from "zod";
import { body, handle } from "@/server/api";
import { listReviews, upsertReview } from "@/server/modules/community";
import { getViewer, requireViewer } from "@/server/session";

export const GET = handle(async (req: Request) => {
  const p = new URL(req.url).searchParams;
  const v = await getViewer();
  return listReviews(p.get("gameId"), { sort: (p.get("sort") as "helpful") ?? "helpful", page: Number(p.get("page") ?? 1), filter: (p.get("filter") as "all") ?? "all", viewerId: v?.id, userId: p.get("userId") ?? undefined });
});
export const POST = handle(async (req: Request) => {
  const v = await requireViewer();
  const input = await body(req, z.object({ gameId: z.string(), recommended: z.boolean(), body: z.string().min(10, "Reviews need at least 10 characters.").max(8000) }));
  return upsertReview(v, input.gameId, input);
});
