import { and, eq, isNotNull, ne, sql } from "drizzle-orm";
import { handle } from "@/server/api";
import { db, schema } from "@/server/db";
import { wishlistCount } from "@/server/modules/library";
import { unreadCounts } from "@/server/modules/notifications";
import { requireViewer } from "@/server/session";

export const GET = handle(async () => {
  const v = await requireViewer();
  const [counts, wishlist, [updates]] = await Promise.all([
    unreadCounts(v.id),
    wishlistCount(v.id),
    db
      .select({ n: sql<number>`count(*)::int` })
      .from(schema.libraryEntry)
      .innerJoin(schema.game, eq(schema.game.id, schema.libraryEntry.gameId))
      .where(and(eq(schema.libraryEntry.userId, v.id), isNotNull(schema.libraryEntry.lastSeenVersionId), isNotNull(schema.game.currentVersionId), ne(schema.libraryEntry.lastSeenVersionId, schema.game.currentVersionId))),
  ]);
  return { ...counts, wishlist, updates: updates?.n ?? 0 };
});
