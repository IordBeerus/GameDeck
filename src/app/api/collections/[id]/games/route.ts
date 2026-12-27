import { z } from "zod";
import { body, handle } from "@/server/api";
import { setCollectionMembership } from "@/server/modules/library";
import { requireViewer } from "@/server/session";

export const POST = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const v = await requireViewer();
  const { gameId, member } = await body(req, z.object({ gameId: z.string(), member: z.boolean() }));
  return setCollectionMembership(v.id, (await ctx.params).id, gameId, member);
});
