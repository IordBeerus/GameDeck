import { z } from "zod";
import { body, handle } from "@/server/api";
import { resolveReport } from "@/server/modules/admin";
import { requireAdmin } from "@/server/session";

export const POST = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const admin = await requireAdmin();
  const { action, resolution } = await body(req, z.object({ action: z.enum(["hide", "dismiss", "delete"]), resolution: z.string().max(300).optional() }));
  return resolveReport(admin, (await ctx.params).id, action, resolution);
});
