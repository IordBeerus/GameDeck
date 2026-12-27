import { and, desc, eq, gt, inArray, isNotNull, sql } from "drizzle-orm";
import { db, schema } from "@/server/db";
import { HttpError } from "@/server/session";
import { isPlayable } from "@/server/modules/catalog/queries";
import { recordActivity } from "@/server/modules/social/activity";

const MAX_HEARTBEAT_GAP = 90; // seconds credited per heartbeat at most (guards against sleeping tabs)

type Owner = { userId: string | null; guestId: string | null };

export async function startSession(owner: Owner, gameId: string) {
  const g = await db.query.game.findFirst({ where: and(eq(schema.game.id, gameId), eq(schema.game.status, "approved")) });
  if (!g) throw new HttpError(404, "Game not found");
  if (!isPlayable(g)) throw new HttpError(409, "This game has no playable browser build.");
  // close any other active session of this owner (one game at a time)
  if (owner.userId) {
    const active = await db.select().from(schema.playSession).where(and(eq(schema.playSession.userId, owner.userId), eq(schema.playSession.status, "active")));
    for (const s of active) await endSession(s.id, owner, {});
  }
  if (owner.userId) {
    // Free games are added to the library the first time they're played (like free-to-play on Steam).
    const [added] = await db.insert(schema.libraryEntry).values({ userId: owner.userId, gameId, lastSeenVersionId: g.currentVersionId }).onConflictDoNothing().returning();
    if (added) await recordActivity(owner.userId, "library_add", { gameId });
    else await db.update(schema.libraryEntry).set({ lastSeenVersionId: g.currentVersionId }).where(and(eq(schema.libraryEntry.userId, owner.userId), eq(schema.libraryEntry.gameId, gameId)));
  }
  const [s] = await db
    .insert(schema.playSession)
    .values({ userId: owner.userId, guestId: owner.userId ? null : owner.guestId, gameId, versionId: g.currentVersionId })
    .returning();
  await db.update(schema.game).set({ playSessionCount: sql`${schema.game.playSessionCount} + 1` }).where(eq(schema.game.id, gameId));
  return s;
}

async function ownSession(sessionId: string, owner: Owner) {
  const s = await db.query.playSession.findFirst({ where: eq(schema.playSession.id, sessionId) });
  if (!s) throw new HttpError(404, "Session not found");
  const mine = owner.userId ? s.userId === owner.userId : s.guestId && s.guestId === owner.guestId;
  if (!mine) throw new HttpError(403, "Not your session");
  return s;
}

function creditedSeconds(s: { lastHeartbeatAt: Date }, now = new Date()) {
  return Math.max(0, Math.min(MAX_HEARTBEAT_GAP, Math.round((now.getTime() - s.lastHeartbeatAt.getTime()) / 1000)));
}

export async function heartbeat(sessionId: string, owner: Owner) {
  const s = await ownSession(sessionId, owner);
  if (s.status !== "active") return { status: s.status, durationSeconds: s.durationSeconds };
  const add = creditedSeconds(s);
  const [u] = await db
    .update(schema.playSession)
    .set({ lastHeartbeatAt: new Date(), durationSeconds: sql`${schema.playSession.durationSeconds} + ${add}` })
    .where(eq(schema.playSession.id, sessionId))
    .returning();
  return { status: u.status, durationSeconds: u.durationSeconds };
}

export async function endSession(sessionId: string, owner: Owner, opts: { error?: string | null }) {
  const s = await ownSession(sessionId, owner);
  if (s.status !== "active") return { durationSeconds: s.durationSeconds };
  const add = creditedSeconds(s);
  const duration = s.durationSeconds + add;
  await db
    .update(schema.playSession)
    .set({ status: opts.error ? "failed" : "ended", endedAt: new Date(), durationSeconds: duration, error: opts.error ?? null, lastHeartbeatAt: new Date() })
    .where(eq(schema.playSession.id, sessionId));
  await db.update(schema.game).set({ totalPlaySeconds: sql`${schema.game.totalPlaySeconds} + ${duration}` }).where(eq(schema.game.id, s.gameId));
  if (s.userId && duration > 0) {
    await db
      .update(schema.libraryEntry)
      .set({ playtimeSeconds: sql`${schema.libraryEntry.playtimeSeconds} + ${duration}`, lastPlayedAt: new Date() })
      .where(and(eq(schema.libraryEntry.userId, s.userId), eq(schema.libraryEntry.gameId, s.gameId)));
    if (duration >= 60) await recordActivity(s.userId, "played", { gameId: s.gameId, data: { minutes: Math.round(duration / 60) } });
  }
  return { durationSeconds: duration };
}

export async function recentSessions(userId: string, gameId?: string, limit = 10) {
  return db
    .select({ s: schema.playSession, title: schema.game.title, slug: schema.game.slug })
    .from(schema.playSession)
    .innerJoin(schema.game, eq(schema.game.id, schema.playSession.gameId))
    .where(and(eq(schema.playSession.userId, userId), gameId ? eq(schema.playSession.gameId, gameId) : undefined, gt(schema.playSession.durationSeconds, 0)))
    .orderBy(desc(schema.playSession.startedAt))
    .limit(limit);
}

/** Map of userId → game currently being played (heartbeat within 2 minutes), for users who share it. */
export async function currentlyPlaying(userIds: string[]) {
  if (!userIds.length) return new Map<string, { slug: string; title: string }>();
  const rows = await db
    .select({ userId: schema.playSession.userId, slug: schema.game.slug, title: schema.game.title })
    .from(schema.playSession)
    .innerJoin(schema.game, eq(schema.game.id, schema.playSession.gameId))
    .innerJoin(schema.user, eq(schema.user.id, schema.playSession.userId))
    .where(
      and(
        inArray(schema.playSession.userId, userIds),
        eq(schema.playSession.status, "active"),
        gt(schema.playSession.lastHeartbeatAt, sql`now() - interval '2 minutes'`),
        eq(schema.user.showCurrentlyPlaying, true),
        isNotNull(schema.playSession.userId),
      ),
    );
  return new Map(rows.map((r) => [r.userId!, { slug: r.slug, title: r.title }]));
}
