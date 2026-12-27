import { z } from "zod";
import { body, handle } from "@/server/api";
import { deleteOwnPost, getDiscussion, moderateDiscussion } from "@/server/modules/community";
import { HttpError, getViewer, requireAdmin, requireViewer } from "@/server/session";

export const GET = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const v = await getViewer();
  const d = await getDiscussion((await ctx.params).id, { page: Number(new URL(req.url).searchParams.get("page") ?? 1), includeHidden: v?.role === "admin" });
  if (!d) throw new HttpError(404, "Discussion not found");
  return d;
});
export const PATCH = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  await requireAdmin();
  return moderateDiscussion((await ctx.params).id, await body(req, z.object({ pinned: z.boolean().optional(), locked: z.boolean().optional(), hidden: z.boolean().optional() })));
});
export const DELETE = handle(async (_req: Request, ctx: { params: Promise<{ id: string }> }) => deleteOwnPost(await requireViewer(), "discussion", (await ctx.params).id));
