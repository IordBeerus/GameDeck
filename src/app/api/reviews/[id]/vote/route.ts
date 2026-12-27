import { z } from "zod";
import { body, handle } from "@/server/api";
import { voteReview } from "@/server/modules/community";
import { requireViewer } from "@/server/session";

export const POST = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const { helpful } = await body(req, z.object({ helpful: z.boolean().nullable() }));
  return voteReview(await requireViewer(), (await ctx.params).id, helpful);
});
