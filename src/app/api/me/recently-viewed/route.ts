import { desc, eq } from "drizzle-orm";
import { handle } from "@/server/api";
import { db, schema } from "@/server/db";
import { gamesByIds } from "@/server/modules/catalog/queries";
import { requireViewer } from "@/server/session";

export const GET = handle(async () => {
  const v = await requireViewer();
  const rows = await db.select({ gameId: schema.gameView.gameId }).from(schema.gameView).where(eq(schema.gameView.userId, v.id)).orderBy(desc(schema.gameView.viewedAt)).limit(10);
  return { items: await gamesByIds(rows.map((r) => r.gameId)) };
});
