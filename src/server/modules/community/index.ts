import fs from "node:fs/promises";
import path from "node:path";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { db, schema } from "@/server/db";
import { uploadsDir } from "@/server/env";
import { HttpError, type Viewer } from "@/server/session";
import { notify } from "@/server/modules/notifications";
import { recordActivity } from "@/server/modules/social/activity";

const author = { id: schema.user.id, username: schema.user.username, name: schema.user.name, image: schema.user.image, role: schema.user.role };

function clean(text: string, max: number) {
  return text.replace(/\r\n/g, "\n").replace(/\n{4,}/g, "\n\n\n").trim().slice(0, max);
}

async function publicGame(gameId: string) {
  const g = await db.query.game.findFirst({ where: and(eq(schema.game.id, gameId), eq(schema.game.status, "approved")) });
  if (!g) throw new HttpError(404, "Game not found");
  return g;
}

/* ───────────────────────── reviews ───────────────────────── */

export async function refreshReviewSummary(gameId: string) {
  await db.execute(sql`
    UPDATE game SET
      review_count = (SELECT count(*) FROM review WHERE game_id = ${gameId} AND hidden = false),
      positive_review_count = (SELECT count(*) FROM review WHERE game_id = ${gameId} AND hidden = false AND recommended = true)
    WHERE id = ${gameId}`);
}

export async function listReviews(gameId: string | null, opts: { sort?: "helpful" | "recent"; page?: number; pageSize?: number; viewerId?: string | null; filter?: "all" | "positive" | "negative"; userId?: string } = {}) {
  const page = Math.max(1, opts.page ?? 1);
  const pageSize = opts.pageSize ?? 10;
  const where = and(
    gameId ? eq(schema.review.gameId, gameId) : undefined,
    opts.userId ? eq(schema.review.userId, opts.userId) : undefined,
    eq(schema.review.hidden, false),
    opts.filter === "positive" ? eq(schema.review.recommended, true) : opts.filter === "negative" ? eq(schema.review.recommended, false) : undefined,
  );
  const order = opts.sort === "recent" ? [desc(schema.review.createdAt)] : [desc(sql`${schema.review.helpfulCount} - ${schema.review.unhelpfulCount}`), desc(schema.review.createdAt)];
  const [rows, [{ count }]] = await Promise.all([
    db
      .select({ r: schema.review, author, game: { slug: schema.game.slug, title: schema.game.title } })
      .from(schema.review)
      .innerJoin(schema.user, eq(schema.user.id, schema.review.userId))
      .innerJoin(schema.game, eq(schema.game.id, schema.review.gameId))
      .where(where)
      .orderBy(...order)
      .limit(pageSize)
      .offset((page - 1) * pageSize),
    db.select({ count: sql<number>`count(*)::int` }).from(schema.review).where(where),
  ]);
  const votes = opts.viewerId && rows.length
    ? await db.select().from(schema.reviewVote).where(and(eq(schema.reviewVote.userId, opts.viewerId), inArray(schema.reviewVote.reviewId, rows.map((r) => r.r.id))))
    : [];
  return {
    items: rows.map(({ r, author, game }) => ({
      id: r.id,
      recommended: r.recommended,
      body: r.body,
      playtimeAtReview: r.playtimeAtReview,
      helpfulCount: r.helpfulCount,
      unhelpfulCount: r.unhelpfulCount,
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
      author,
      game,
      myVote: votes.find((v) => v.reviewId === r.id)?.helpful ?? null,
    })),
    total: count,
    page,
    pages: Math.max(1, Math.ceil(count / pageSize)),
  };
}

export async function upsertReview(viewer: Viewer, gameId: string, input: { recommended: boolean; body: string }) {
  await publicGame(gameId);
  const body = clean(input.body, 8000);
  if (body.length < 10) throw new HttpError(400, "Reviews need at least 10 characters.");
  const entry = await db.query.libraryEntry.findFirst({ where: and(eq(schema.libraryEntry.userId, viewer.id), eq(schema.libraryEntry.gameId, gameId)) });
  const existing = await db.query.review.findFirst({ where: and(eq(schema.review.userId, viewer.id), eq(schema.review.gameId, gameId)) });
  const [row] = await db
    .insert(schema.review)
    .values({ gameId, userId: viewer.id, recommended: input.recommended, body, playtimeAtReview: entry?.playtimeSeconds ?? 0 })
    .onConflictDoUpdate({ target: [schema.review.gameId, schema.review.userId], set: { recommended: input.recommended, body, playtimeAtReview: entry?.playtimeSeconds ?? 0 } })
    .returning();
  await refreshReviewSummary(gameId);
  if (!existing) await recordActivity(viewer.id, "review", { gameId, targetId: row.id, data: { recommended: input.recommended } });
  return row;
}

export async function deleteReview(viewer: Viewer, reviewId: string) {
  const r = await db.query.review.findFirst({ where: eq(schema.review.id, reviewId) });
  if (!r) throw new HttpError(404, "Review not found");
  if (r.userId !== viewer.id && viewer.role !== "admin") throw new HttpError(403, "You can only delete your own review.");
  await db.delete(schema.review).where(eq(schema.review.id, reviewId));
  await refreshReviewSummary(r.gameId);
  return { ok: true };
}

export async function voteReview(viewer: Viewer, reviewId: string, helpful: boolean | null) {
  const r = await db.query.review.findFirst({ where: eq(schema.review.id, reviewId) });
  if (!r || r.hidden) throw new HttpError(404, "Review not found");
  if (r.userId === viewer.id) throw new HttpError(400, "You can't vote on your own review.");
  const before = await db.query.reviewVote.findFirst({ where: and(eq(schema.reviewVote.reviewId, reviewId), eq(schema.reviewVote.userId, viewer.id)) });
  if (helpful === null) await db.delete(schema.reviewVote).where(and(eq(schema.reviewVote.reviewId, reviewId), eq(schema.reviewVote.userId, viewer.id)));
  else
    await db
      .insert(schema.reviewVote)
      .values({ reviewId, userId: viewer.id, helpful })
      .onConflictDoUpdate({ target: [schema.reviewVote.reviewId, schema.reviewVote.userId], set: { helpful } });
  const [counts] = await db
    .update(schema.review)
    .set({
      helpfulCount: sql`(SELECT count(*) FROM review_vote WHERE review_id = ${reviewId} AND helpful)`,
      unhelpfulCount: sql`(SELECT count(*) FROM review_vote WHERE review_id = ${reviewId} AND NOT helpful)`,
    })
    .where(eq(schema.review.id, reviewId))
    .returning({ helpfulCount: schema.review.helpfulCount, unhelpfulCount: schema.review.unhelpfulCount });
  if (helpful === true && !before) {
    const g = await db.query.game.findFirst({ where: eq(schema.game.id, r.gameId) });
    await notify(r.userId, { type: "review_vote", title: `${viewer.name} found your review helpful`, body: g ? `Your review of ${g.title}` : "", link: g ? `/game/${g.slug}#reviews` : undefined });
  }
  return counts;
}

/* ───────────────────────── discussions ───────────────────────── */

export async function listDiscussions(opts: { gameId?: string | null; scope?: "all" | "general"; page?: number; pageSize?: number; q?: string; includeHidden?: boolean } = {}) {
  const page = Math.max(1, opts.page ?? 1);
  const pageSize = opts.pageSize ?? 20;
  const where = and(
    opts.gameId ? eq(schema.discussion.gameId, opts.gameId) : opts.scope === "general" ? sql`${schema.discussion.gameId} IS NULL` : undefined,
    opts.includeHidden ? undefined : eq(schema.discussion.hidden, false),
    opts.q ? sql`(${schema.discussion.title} ILIKE ${`%${opts.q}%`} OR ${schema.discussion.body} ILIKE ${`%${opts.q}%`})` : undefined,
  );
  const [rows, [{ count }]] = await Promise.all([
    db
      .select({ d: schema.discussion, author, game: { slug: schema.game.slug, title: schema.game.title } })
      .from(schema.discussion)
      .leftJoin(schema.user, eq(schema.user.id, schema.discussion.authorId))
      .leftJoin(schema.game, eq(schema.game.id, schema.discussion.gameId))
      .where(where)
      .orderBy(desc(schema.discussion.pinned), desc(schema.discussion.lastActivityAt))
      .limit(pageSize)
      .offset((page - 1) * pageSize),
    db.select({ count: sql<number>`count(*)::int` }).from(schema.discussion).where(where),
  ]);
  return {
    items: rows.map(({ d, author, game }) => ({
      id: d.id,
      title: d.title,
      excerpt: d.body.slice(0, 180),
      replyCount: d.replyCount,
      lastActivityAt: d.lastActivityAt.toISOString(),
      createdAt: d.createdAt.toISOString(),
      pinned: d.pinned,
      locked: d.locked,
      author: author?.id ? author : null,
      game: game?.slug ? game : null,
    })),
    total: count,
    page,
    pages: Math.max(1, Math.ceil(count / pageSize)),
  };
}

export async function createDiscussion(viewer: Viewer, input: { gameId?: string | null; title: string; body: string }) {
  if (input.gameId) await publicGame(input.gameId);
  const title = clean(input.title, 140);
  const body = clean(input.body, 10000);
  if (title.length < 4) throw new HttpError(400, "Give your topic a title (at least 4 characters).");
  if (body.length < 2) throw new HttpError(400, "Write something in your post.");
  const [row] = await db.insert(schema.discussion).values({ gameId: input.gameId ?? null, authorId: viewer.id, title, body }).returning();
  await recordActivity(viewer.id, "discussion", { gameId: input.gameId ?? null, targetId: row.id, data: { title } });
  return row;
}

export async function getDiscussion(id: string, opts: { page?: number; pageSize?: number; includeHidden?: boolean } = {}) {
  const page = Math.max(1, opts.page ?? 1);
  const pageSize = opts.pageSize ?? 30;
  const [d] = await db
    .select({ d: schema.discussion, author, game: { id: schema.game.id, slug: schema.game.slug, title: schema.game.title } })
    .from(schema.discussion)
    .leftJoin(schema.user, eq(schema.user.id, schema.discussion.authorId))
    .leftJoin(schema.game, eq(schema.game.id, schema.discussion.gameId))
    .where(eq(schema.discussion.id, id));
  if (!d || (d.d.hidden && !opts.includeHidden)) return null;
  const where = and(eq(schema.reply.discussionId, id), opts.includeHidden ? undefined : eq(schema.reply.hidden, false));
  const [replies, [{ count }]] = await Promise.all([
    db
      .select({ r: schema.reply, author })
      .from(schema.reply)
      .leftJoin(schema.user, eq(schema.user.id, schema.reply.authorId))
      .where(where)
      .orderBy(asc(schema.reply.createdAt))
      .limit(pageSize)
      .offset((page - 1) * pageSize),
    db.select({ count: sql<number>`count(*)::int` }).from(schema.reply).where(where),
  ]);
  return {
    discussion: { ...d.d, createdAt: d.d.createdAt.toISOString(), updatedAt: d.d.updatedAt.toISOString(), lastActivityAt: d.d.lastActivityAt.toISOString() },
    author: d.author?.id ? d.author : null,
    game: d.game?.id ? d.game : null,
    replies: replies.map(({ r, author }) => ({ id: r.id, body: r.body, createdAt: r.createdAt.toISOString(), hidden: r.hidden, author: author?.id ? author : null })),
    total: count,
    page,
    pages: Math.max(1, Math.ceil(count / pageSize)),
  };
}

export async function replyToDiscussion(viewer: Viewer, discussionId: string, bodyText: string) {
  const d = await db.query.discussion.findFirst({ where: eq(schema.discussion.id, discussionId) });
  if (!d || d.hidden) throw new HttpError(404, "Discussion not found");
  if (d.locked && viewer.role !== "admin") throw new HttpError(423, "This discussion is locked.");
  const body = clean(bodyText, 10000);
  if (body.length < 1) throw new HttpError(400, "Write a reply first.");
  const [row] = await db.insert(schema.reply).values({ discussionId, authorId: viewer.id, body }).returning();
  await db
    .update(schema.discussion)
    .set({ replyCount: sql`${schema.discussion.replyCount} + 1`, lastActivityAt: new Date() })
    .where(eq(schema.discussion.id, discussionId));
  await recordActivity(viewer.id, "reply", { gameId: d.gameId, targetId: discussionId, data: { title: d.title } });
  if (d.authorId && d.authorId !== viewer.id) {
    await notify(d.authorId, { type: "reply", title: `${viewer.name} replied to “${d.title.slice(0, 60)}”`, body: body.slice(0, 140), link: `/community/discussions/${d.id}` });
  }
  return row;
}

export async function moderateDiscussion(id: string, patch: { pinned?: boolean; locked?: boolean; hidden?: boolean }) {
  await db.update(schema.discussion).set(patch).where(eq(schema.discussion.id, id));
  return { ok: true };
}

export async function deleteOwnPost(viewer: Viewer, kind: "discussion" | "reply", id: string) {
  if (kind === "discussion") {
    const d = await db.query.discussion.findFirst({ where: eq(schema.discussion.id, id) });
    if (!d) throw new HttpError(404, "Not found");
    if (d.authorId !== viewer.id && viewer.role !== "admin") throw new HttpError(403, "Not allowed");
    await db.delete(schema.discussion).where(eq(schema.discussion.id, id));
  } else {
    const r = await db.query.reply.findFirst({ where: eq(schema.reply.id, id) });
    if (!r) throw new HttpError(404, "Not found");
    if (r.authorId !== viewer.id && viewer.role !== "admin") throw new HttpError(403, "Not allowed");
    await db.delete(schema.reply).where(eq(schema.reply.id, id));
    await db.update(schema.discussion).set({ replyCount: sql`GREATEST(${schema.discussion.replyCount} - 1, 0)` }).where(eq(schema.discussion.id, r.discussionId));
  }
  return { ok: true };
}

/* ───────────────────────── screenshots ───────────────────────── */

const IMAGE_SIGNATURES: { ext: string; type: string; sig: number[] }[] = [
  { ext: "png", type: "image/png", sig: [0x89, 0x50, 0x4e, 0x47] },
  { ext: "jpg", type: "image/jpeg", sig: [0xff, 0xd8, 0xff] },
  { ext: "webp", type: "image/webp", sig: [0x52, 0x49, 0x46, 0x46] },
];

export function sniffImage(buf: Buffer) {
  return IMAGE_SIGNATURES.find((s) => s.sig.every((b, i) => buf[i] === b)) ?? null;
}

export async function saveUpload(folder: "screenshots" | "avatars", buf: Buffer, maxBytes: number) {
  if (buf.length > maxBytes) throw new HttpError(413, `Image is larger than ${Math.round(maxBytes / 1e6)} MB.`);
  const kind = sniffImage(buf);
  if (!kind) throw new HttpError(415, "Only PNG, JPEG or WebP images are supported.");
  const name = `${crypto.randomUUID()}.${kind.ext}`;
  const dir = path.join(/*turbopackIgnore: true*/ uploadsDir(), folder);
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(/*turbopackIgnore: true*/ dir, name), buf);
  return `/media/uploads/${folder}/${name}`;
}

export async function shareScreenshot(viewer: Viewer, gameId: string, buf: Buffer, caption: string) {
  await publicGame(gameId);
  const url = await saveUpload("screenshots", buf, 6 * 1024 * 1024);
  const [row] = await db.insert(schema.screenshot).values({ userId: viewer.id, gameId, filePath: url, caption: clean(caption, 200) }).returning();
  await recordActivity(viewer.id, "screenshot", { gameId, targetId: row.id, data: { url } });
  return row;
}

export async function listScreenshots(opts: { gameId?: string; userId?: string; page?: number; pageSize?: number }) {
  const page = Math.max(1, opts.page ?? 1);
  const pageSize = opts.pageSize ?? 24;
  const where = and(
    eq(schema.screenshot.hidden, false),
    opts.gameId ? eq(schema.screenshot.gameId, opts.gameId) : undefined,
    opts.userId ? eq(schema.screenshot.userId, opts.userId) : undefined,
    sql`${schema.user.profileVisibility} <> 'private'`,
  );
  const [rows, [{ count }]] = await Promise.all([
    db
      .select({ s: schema.screenshot, author, game: { slug: schema.game.slug, title: schema.game.title } })
      .from(schema.screenshot)
      .innerJoin(schema.user, eq(schema.user.id, schema.screenshot.userId))
      .innerJoin(schema.game, eq(schema.game.id, schema.screenshot.gameId))
      .where(where)
      .orderBy(desc(schema.screenshot.createdAt))
      .limit(pageSize)
      .offset((page - 1) * pageSize),
    db.select({ count: sql<number>`count(*)::int` }).from(schema.screenshot).innerJoin(schema.user, eq(schema.user.id, schema.screenshot.userId)).where(where),
  ]);
  return {
    items: rows.map(({ s, author, game }) => ({ id: s.id, url: s.filePath, caption: s.caption, createdAt: s.createdAt.toISOString(), author, game })),
    total: count,
    page,
    pages: Math.max(1, Math.ceil(count / pageSize)),
  };
}

/* ───────────────────────── reports ───────────────────────── */

export async function createReport(viewer: Viewer, input: { targetType: (typeof schema.reportTarget.enumValues)[number]; targetId: string; reason: string; details?: string }) {
  const [row] = await db
    .insert(schema.moderationReport)
    .values({ reporterId: viewer.id, targetType: input.targetType, targetId: input.targetId, reason: clean(input.reason, 80), details: clean(input.details ?? "", 1000) })
    .onConflictDoNothing()
    .returning();
  return { reported: true, duplicate: !row };
}
