import { z } from "zod";
import { body, handle } from "@/server/api";
import { replyToDiscussion } from "@/server/modules/community";
import { requireViewer } from "@/server/session";

export const POST = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const { body: text } = await body(req, z.object({ body: z.string().min(1, "Write a reply first.").max(10000) }));
  return replyToDiscussion(await requireViewer(), (await ctx.params).id, text);
});
