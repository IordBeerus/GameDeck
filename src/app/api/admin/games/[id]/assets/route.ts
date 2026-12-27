import { z } from "zod";
import { body, handle } from "@/server/api";
import { addArtwork } from "@/server/modules/admin";
import { requireAdmin } from "@/server/session";

export const POST = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  await requireAdmin();
  const input = await body(req, z.object({ url: z.string().min(1).max(600), kind: z.enum(["screenshot", "banner", "logo", "cover"]), attribution: z.string().min(1).max(300), license: z.string().max(40).nullable().optional() }));
  return addArtwork((await ctx.params).id, input);
});
