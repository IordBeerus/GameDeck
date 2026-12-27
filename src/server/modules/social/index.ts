import { and, asc, desc, eq, gt, ilike, inArray, isNull, ne, or, sql } from "drizzle-orm";
import { db, schema } from "@/server/db";
import { HttpError, type Viewer } from "@/server/session";
import { notify } from "@/server/modules/notifications";
import { currentlyPlaying } from "@/server/modules/play";
import { recordActivity } from "./activity";

export const ONLINE_WINDOW_MS = 3 * 60_000;

export type PublicUser = { id: string; username: string; name: string; image: string | null };
const pub = { id: schema.user.id, username: schema.user.username, name: schema.user.name, image: schema.user.image };

export async function areFriends(a: string, b: string) {
  if (a === b) return true;
  const f = await db.query.friendship.findFirst({ where: and(eq(schema.friendship.userId, a), eq(schema.friendship.friendId, b)) });
  return !!f;
}

/** Can `viewer` see something with `level` visibility owned by `ownerId`? */
export async function canSee(viewer: { id: string; role?: string } | null, ownerId: string, level: "public" | "friends" | "private") {
  if (level === "public") return true;
  if (!viewer) return false;
  if (viewer.id === ownerId || viewer.role === "admin") return true;
  if (level === "friends") return areFriends(viewer.id, ownerId);
  return false;
}

export function presence(u: { lastSeenAt: Date | null }, playing?: { slug: string; title: string } | null) {
  const online = !!u.lastSeenAt && Date.now() - u.lastSeenAt.getTime() < ONLINE_WINDOW_MS;
  return { online, playing: online ? (playing ?? null) : null, lastSeenAt: u.lastSeenAt?.toISOString() ?? null };
}

export async function listFriends(userId: string) {
  const rows = await db
    .select({ ...pub, lastSeenAt: schema.user.lastSeenAt, since: schema.friendship.createdAt })
    .from(schema.friendship)
    .innerJoin(schema.user, eq(schema.user.id, schema.friendship.friendId))
    .where(eq(schema.friendship.userId, userId))
    .orderBy(desc(schema.user.lastSeenAt));
  const playing = await currentlyPlaying(rows.map((r) => r.id));
  return rows
    .map((r) => ({ id: r.id, username: r.username, name: r.name, image: r.image, since: r.since.toISOString(), ...presence(r, playing.get(r.id)) }))
    .sort((a, b) => Number(!!b.playing) - Number(!!a.playing) || Number(b.online) - Number(a.online) || a.name.localeCompare(b.name));
}

export async function pendingRequests(userId: string) {
  const [incoming, outgoing] = await Promise.all([
    db
      .select({ id: schema.friendRequest.id, createdAt: schema.friendRequest.createdAt, user: pub })
      .from(schema.friendRequest)
      .innerJoin(schema.user, eq(schema.user.id, schema.friendRequest.fromUserId))
      .where(and(eq(schema.friendRequest.toUserId, userId), eq(schema.friendRequest.status, "pending")))
      .orderBy(desc(schema.friendRequest.createdAt)),
    db
      .select({ id: schema.friendRequest.id, createdAt: schema.friendRequest.createdAt, user: pub })
      .from(schema.friendRequest)
      .innerJoin(schema.user, eq(schema.user.id, schema.friendRequest.toUserId))
      .where(and(eq(schema.friendRequest.fromUserId, userId), eq(schema.friendRequest.status, "pending")))
      .orderBy(desc(schema.friendRequest.createdAt)),
  ]);
  return { incoming, outgoing };
}

export async function sendFriendRequest(viewer: Viewer, username: string) {
  const target = await db.query.user.findFirst({ where: eq(schema.user.username, username.trim().toLowerCase().replace(/^@/, "")) });
  if (!target) throw new HttpError(404, "No user with that username.");
  if (target.id === viewer.id) throw new HttpError(400, "You can't add yourself.");
  if (await areFriends(viewer.id, target.id)) throw new HttpError(409, "You're already friends.");
  // If they already asked us, accept instead.
  const reverse = await db.query.friendRequest.findFirst({
    where: and(eq(schema.friendRequest.fromUserId, target.id), eq(schema.friendRequest.toUserId, viewer.id), eq(schema.friendRequest.status, "pending")),
  });
  if (reverse) return respondToRequest(viewer, reverse.id, true);
  const existing = await db.query.friendRequest.findFirst({
    where: and(eq(schema.friendRequest.fromUserId, viewer.id), eq(schema.friendRequest.toUserId, target.id), eq(schema.friendRequest.status, "pending")),
  });
  if (existing) return { status: "pending", requestId: existing.id };
  const [req] = await db.insert(schema.friendRequest).values({ fromUserId: viewer.id, toUserId: target.id }).returning();
  await notify(target.id, { type: "friend_request", title: `${viewer.name} sent you a friend request`, link: "/friends", data: { requestId: req.id } });
  return { status: "pending", requestId: req.id };
}

export async function respondToRequest(viewer: Viewer, requestId: string, accept: boolean) {
  const req = await db.query.friendRequest.findFirst({ where: eq(schema.friendRequest.id, requestId) });
  if (!req || req.toUserId !== viewer.id || req.status !== "pending") throw new HttpError(404, "Friend request not found.");
  await db.update(schema.friendRequest).set({ status: accept ? "accepted" : "declined", respondedAt: new Date() }).where(eq(schema.friendRequest.id, requestId));
  if (accept) {
    await db
      .insert(schema.friendship)
      .values([
        { userId: req.fromUserId, friendId: req.toUserId },
        { userId: req.toUserId, friendId: req.fromUserId },
      ])
      .onConflictDoNothing();
    await notify(req.fromUserId, { type: "friend_accepted", title: `${viewer.name} accepted your friend request`, link: `/profile/${viewer.username}` });
    await recordActivity(viewer.id, "friend", { targetId: req.fromUserId });
    await recordActivity(req.fromUserId, "friend", { targetId: viewer.id });
  }
  return { status: accept ? "accepted" : "declined" };
}

export async function cancelRequest(viewer: Viewer, requestId: string) {
  await db
    .update(schema.friendRequest)
    .set({ status: "cancelled", respondedAt: new Date() })
    .where(and(eq(schema.friendRequest.id, requestId), eq(schema.friendRequest.fromUserId, viewer.id), eq(schema.friendRequest.status, "pending")));
  return { status: "cancelled" };
}

export async function removeFriend(viewer: Viewer, friendId: string) {
  await db
    .delete(schema.friendship)
    .where(or(and(eq(schema.friendship.userId, viewer.id), eq(schema.friendship.friendId, friendId)), and(eq(schema.friendship.userId, friendId), eq(schema.friendship.friendId, viewer.id))));
  return { removed: true };
}

export async function searchUsers(q: string, excludeId?: string) {
  const term = q.trim().replace(/^@/, "");
  if (term.length < 2) return [];
  return db
    .select(pub)
    .from(schema.user)
    .where(and(or(ilike(schema.user.username, `%${term}%`), ilike(schema.user.name, `%${term}%`)), excludeId ? ne(schema.user.id, excludeId) : undefined, ne(schema.user.profileVisibility, "private")))
    .orderBy(asc(schema.user.username))
    .limit(10);
}

export async function relationship(viewerId: string | null, otherId: string) {
  if (!viewerId) return "none" as const;
  if (viewerId === otherId) return "self" as const;
  if (await areFriends(viewerId, otherId)) return "friends" as const;
  const req = await db.query.friendRequest.findFirst({
    where: and(
      eq(schema.friendRequest.status, "pending"),
      or(and(eq(schema.friendRequest.fromUserId, viewerId), eq(schema.friendRequest.toUserId, otherId)), and(eq(schema.friendRequest.fromUserId, otherId), eq(schema.friendRequest.toUserId, viewerId))),
    ),
  });
  if (!req) return "none" as const;
  return req.fromUserId === viewerId ? ("outgoing" as const) : ("incoming" as const);
}

/* ───────────────────────── direct messages ───────────────────────── */

export async function canMessage(sender: Viewer, recipientId: string) {
  const r = await db.query.user.findFirst({ where: eq(schema.user.id, recipientId) });
  if (!r) return { ok: false, reason: "User not found" };
  if (r.allowMessagesFrom === "private") return { ok: false, reason: `${r.name} isn't accepting messages.` };
  if (r.allowMessagesFrom === "friends" && !(await areFriends(sender.id, recipientId))) return { ok: false, reason: `${r.name} only accepts messages from friends.` };
  return { ok: true, reason: null };
}

export async function sendMessage(viewer: Viewer, recipientId: string, text: string) {
  const body = text.trim().slice(0, 2000);
  if (!body) throw new HttpError(400, "Message is empty.");
  const check = await canMessage(viewer, recipientId);
  if (!check.ok) throw new HttpError(403, check.reason!);
  const [m] = await db.insert(schema.directMessage).values({ senderId: viewer.id, recipientId, body }).returning();
  // one notification per unread burst
  const unread = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(schema.directMessage)
    .where(and(eq(schema.directMessage.senderId, viewer.id), eq(schema.directMessage.recipientId, recipientId), isNull(schema.directMessage.readAt)));
  if ((unread[0]?.n ?? 0) <= 1) await notify(recipientId, { type: "message", title: `New message from ${viewer.name}`, body: body.slice(0, 120), link: `/messages/${viewer.username}` });
  return m;
}

export async function conversations(userId: string) {
  const rows = await db.execute<{ other_id: string; last_at: Date; last_body: string; last_sender: string; unread: number }>(sql`
    SELECT other_id, last_at, last_body, last_sender, unread FROM (
      SELECT CASE WHEN sender_id = ${userId} THEN recipient_id ELSE sender_id END AS other_id,
             created_at AS last_at, body AS last_body, sender_id AS last_sender,
             row_number() OVER (PARTITION BY CASE WHEN sender_id = ${userId} THEN recipient_id ELSE sender_id END ORDER BY created_at DESC) AS rn,
             count(*) FILTER (WHERE recipient_id = ${userId} AND read_at IS NULL) OVER (PARTITION BY CASE WHEN sender_id = ${userId} THEN recipient_id ELSE sender_id END) AS unread
      FROM direct_message WHERE sender_id = ${userId} OR recipient_id = ${userId}
    ) t WHERE rn = 1 ORDER BY last_at DESC LIMIT 50`);
  const ids = rows.rows.map((r) => r.other_id);
  const users = ids.length ? await db.select({ ...pub, lastSeenAt: schema.user.lastSeenAt }).from(schema.user).where(inArray(schema.user.id, ids)) : [];
  return rows.rows
    .map((r) => {
      const u = users.find((x) => x.id === r.other_id);
      return u
        ? { user: { id: u.id, username: u.username, name: u.name, image: u.image }, online: presence(u).online, lastAt: new Date(r.last_at).toISOString(), lastBody: r.last_body, fromMe: r.last_sender === userId, unread: Number(r.unread) }
        : null;
    })
    .filter((x): x is NonNullable<typeof x> => !!x);
}

export async function thread(userId: string, otherId: string, opts: { after?: Date; limit?: number } = {}) {
  const rows = await db
    .select()
    .from(schema.directMessage)
    .where(
      and(
        or(and(eq(schema.directMessage.senderId, userId), eq(schema.directMessage.recipientId, otherId)), and(eq(schema.directMessage.senderId, otherId), eq(schema.directMessage.recipientId, userId))),
        opts.after ? gt(schema.directMessage.createdAt, opts.after) : undefined,
      ),
    )
    .orderBy(desc(schema.directMessage.createdAt))
    .limit(opts.limit ?? 100);
  await db
    .update(schema.directMessage)
    .set({ readAt: new Date() })
    .where(and(eq(schema.directMessage.senderId, otherId), eq(schema.directMessage.recipientId, userId), isNull(schema.directMessage.readAt)));
  return rows.reverse().map((m) => ({ id: m.id, body: m.body, fromMe: m.senderId === userId, createdAt: m.createdAt.toISOString(), readAt: m.readAt?.toISOString() ?? null }));
}
