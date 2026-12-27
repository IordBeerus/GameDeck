import { z } from "zod";
import { body, handle } from "@/server/api";
import { deleteArtwork, updateArtwork } from "@/server/modules/admin";
import { requireAdmin } from "@/server/session";

export const PATCH = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  await requireAdmin();
  return updateArtwork((await ctx.params).id, await body(req, z.object({ hidden: z.boolean().optional(), kind: z.enum(["screenshot", "banner", "logo", "cover"]).optional(), position: z.number().int().optional(), attribution: z.string().max(300).optional() })));
});
export const DELETE = handle(async (_req: Request, ctx: { params: Promise<{ id: string }> }) => {
  await requireAdmin();
  return deleteArtwork((await ctx.params).id);
});
