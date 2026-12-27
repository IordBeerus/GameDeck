import { z } from "zod";
import { body, handle } from "@/server/api";
import { createDiscussion, listDiscussions } from "@/server/modules/community";
import { requireViewer } from "@/server/session";

export const GET = handle(async (req: Request) => {
  const p = new URL(req.url).searchParams;
  return listDiscussions({ gameId: p.get("gameId"), scope: (p.get("scope") as "all") ?? "all", page: Number(p.get("page") ?? 1), q: p.get("q") ?? undefined });
});
export const POST = handle(async (req: Request) => {
  const v = await requireViewer();
  const input = await body(req, z.object({ gameId: z.string().nullable().optional(), title: z.string().min(4, "Give your topic a title (at least 4 characters).").max(140), body: z.string().min(2, "Write something in your post.").max(10000) }));
  return createDiscussion(v, input);
});
