import { z } from "zod";
import { body, handle } from "@/server/api";
import { setGameStatus } from "@/server/modules/admin";
import { requireAdmin } from "@/server/session";

export const POST = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const admin = await requireAdmin();
  const { status, notes, force } = await body(req, z.object({ status: z.enum(["approved", "rejected", "pending_review", "delisted"]), notes: z.string().max(1000).optional(), force: z.boolean().optional() }));
  return setGameStatus(admin, (await ctx.params).id, status, notes, { force });
});
