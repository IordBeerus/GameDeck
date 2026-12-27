import { z } from "zod";
import { body, handle } from "@/server/api";
import { approveLicense } from "@/server/modules/admin";
import { requireAdmin } from "@/server/session";

export const POST = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  await requireAdmin();
  const { approved, spdx } = await body(req, z.object({ approved: z.boolean(), spdx: z.string().max(40).nullable().optional() }));
  return approveLicense((await ctx.params).id, approved, spdx);
});
