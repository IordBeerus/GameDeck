import { and, desc, eq, gt, inArray, sql } from "drizzle-orm";
import { db, schema } from "@/server/db";

export type ActivityType = "library_add" | "played" | "review" | "discussion" | "reply" | "screenshot" | "friend" | "wishlist";

export async function recordActivity(userId: string, type: ActivityType, opts: { gameId?: string | null; targetId?: string | null; data?: Record<string, unknown> } = {}) {
  if (type === "played" && opts.gameId) {
    // Aggregate play activity: one entry per game per day, updated with total minutes.
    const existing = await db.query.activity.findFirst({
      where: and(eq(schema.activity.userId, userId), eq(schema.activity.type, "played"), eq(schema.activity.gameId, opts.gameId), gt(schema.activity.createdAt, sql`date_trunc('day', now())`)),
    });
    if (existing) {
      const minutes = Number((existing.data as { minutes?: number }).minutes ?? 0) + Number(opts.data?.minutes ?? 0);
      await db.update(schema.activity).set({ data: { ...existing.data, minutes } }).where(eq(schema.activity.id, existing.id));
      return existing;
    }
  }
  const [row] = await db
    .insert(schema.activity)
    .values({ userId, type, gameId: opts.gameId ?? null, targetId: opts.targetId ?? null, data: opts.data ?? {} })
    .returning();
  return row;
}

export type FeedItem = {
  id: string;
  type: string;
  createdAt: string;
  data: Record<string, unknown>;
  targetId: string | null;
  user: { id: string; username: string; name: string; image: string | null };
  game: { slug: string; title: string } | null;
};

export async function getFeed(opts: { userIds?: string[]; gameId?: string; limit?: number; before?: Date }) {
  const where = [
    opts.userIds ? (opts.userIds.length ? inArray(schema.activity.userId, opts.userIds) : sql`false`) : undefined,
    opts.gameId ? eq(schema.activity.gameId, opts.gameId) : undefined,
    opts.before ? sql`${schema.activity.createdAt} < ${opts.before}` : undefined,
    // respect profile privacy for activity shown to others
    sql`${schema.user.profileVisibility} <> 'private'`,
  ].filter(Boolean);
  const rows = await db
    .select({
      a: schema.activity,
      user: { id: schema.user.id, username: schema.user.username, name: schema.user.name, image: schema.user.image },
      game: { slug: schema.game.slug, title: schema.game.title },
    })
    .from(schema.activity)
    .innerJoin(schema.user, eq(schema.user.id, schema.activity.userId))
    .leftJoin(schema.game, eq(schema.game.id, schema.activity.gameId))
    .where(and(...(where as never[])))
    .orderBy(desc(schema.activity.createdAt))
    .limit(opts.limit ?? 30);
  return rows.map(
    (r): FeedItem => ({
      id: r.a.id,
      type: r.a.type,
      createdAt: r.a.createdAt.toISOString(),
      data: r.a.data,
      targetId: r.a.targetId,
      user: r.user,
      game: r.game?.slug ? { slug: r.game.slug, title: r.game.title } : null,
    }),
  );
}
