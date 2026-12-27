import { z } from "zod";
import { body, handle } from "@/server/api";
import { cancelRequest, respondToRequest } from "@/server/modules/social";
import { requireViewer } from "@/server/session";

export const POST = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const v = await requireViewer();
  const { action } = await body(req, z.object({ action: z.enum(["accept", "decline", "cancel"]) }));
  const id = (await ctx.params).id;
  return action === "cancel" ? cancelRequest(v, id) : respondToRequest(v, id, action === "accept");
});
