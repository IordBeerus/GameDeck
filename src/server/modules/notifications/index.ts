import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { db, schema } from "@/server/db";
import type { NotificationPrefs } from "@/server/db/schema";

const PREF_FOR_TYPE: Record<string, keyof NotificationPrefs | null> = {
  friend_request: "friendRequests",
  friend_accepted: "friendRequests",
  message: "messages",
  reply: "replies",
  review_vote: "reviewVotes",
  game_playable: "wishlist",
  wishlist_update: "wishlist",
  game_update: "gameUpdates",
  report_resolved: null,
  submission: null,
};

export async function notify(
  userId: string,
  n: { type: string; title: string; body?: string; link?: string; data?: Record<string, unknown> },
) {
  const pref = PREF_FOR_TYPE[n.type];
  if (pref) {
    const settings = await db.query.userSettings.findFirst({ where: eq(schema.userSettings.userId, userId) });
    if (settings && settings.notificationPrefs[pref] === false) return null;
  }
  const [row] = await db
    .insert(schema.notification)
    .values({ userId, type: n.type, title: n.title, body: n.body ?? "", link: n.link ?? null, data: n.data ?? {} })
    .returning();
  return row;
}

export async function listNotifications(userId: string, limit = 30, before?: Date) {
  return db
    .select()
    .from(schema.notification)
    .where(and(eq(schema.notification.userId, userId), before ? sql`${schema.notification.createdAt} < ${before}` : undefined))
    .orderBy(desc(schema.notification.createdAt))
    .limit(limit);
}

export async function unreadCounts(userId: string) {
  const [n] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(schema.notification)
    .where(and(eq(schema.notification.userId, userId), isNull(schema.notification.readAt)));
  const [m] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(schema.directMessage)
    .where(and(eq(schema.directMessage.recipientId, userId), isNull(schema.directMessage.readAt)));
  const [f] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(schema.friendRequest)
    .where(and(eq(schema.friendRequest.toUserId, userId), eq(schema.friendRequest.status, "pending")));
  return { notifications: n?.count ?? 0, messages: m?.count ?? 0, friendRequests: f?.count ?? 0 };
}
