import { and, eq, inArray, isNull } from "drizzle-orm";
import { z } from "zod";
import { body, handle } from "@/server/api";
import { db, schema } from "@/server/db";
import { requireViewer } from "@/server/session";

export const POST = handle(async (req: Request) => {
  const v = await requireViewer();
  const { ids } = await body(req, z.object({ ids: z.array(z.string()).optional() }));
  await db
    .update(schema.notification)
    .set({ readAt: new Date() })
    .where(and(eq(schema.notification.userId, v.id), isNull(schema.notification.readAt), ids?.length ? inArray(schema.notification.id, ids) : undefined));
  return { ok: true };
});
