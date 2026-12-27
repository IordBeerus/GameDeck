import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { body, handle } from "@/server/api";
import { db, schema } from "@/server/db";
import { requireAdmin } from "@/server/session";

export const POST = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  await requireAdmin();
  const id = (await ctx.params).id;
  const { action } = await body(req, z.object({ action: z.enum(["cancel", "retry"]) }));
  if (action === "cancel") await db.update(schema.syncJob).set({ status: "cancelled", finishedAt: new Date() }).where(and(eq(schema.syncJob.id, id), eq(schema.syncJob.status, "queued")));
  else await db.update(schema.syncJob).set({ status: "queued", attempts: 0, error: null, runAt: new Date(), finishedAt: null }).where(eq(schema.syncJob.id, id));
  return { ok: true };
});
