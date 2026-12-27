import { onGameReviewed } from "@/server/modules/submissions";
import { and, asc, count, desc, eq, gt, inArray, sql } from "drizzle-orm";
import { db, schema } from "@/server/db";
import type { Viewer } from "@/server/session";
import { HttpError } from "@/server/session";
import { invalidateCatalog } from "@/server/modules/catalog/cache";
import { evaluateLicense, licenseName } from "@/server/modules/github/license";
import { slugify } from "@/server/modules/metadata/build";
import { notify } from "@/server/modules/notifications";
import { refreshReviewSummary } from "@/server/modules/community";
import { enqueueJob } from "@/server/jobs/queue";

export type ReadinessItem = { key: string; ok: boolean; label: string; detail?: string };

export function publishReadiness(g: typeof schema.game.$inferSelect, r: typeof schema.repository.$inferSelect): ReadinessItem[] {
  const license = r.licenseCheck;
  const playable = g.adapter !== "none";
  return [
    { key: "license", ok: !!license?.permitsRedistribution, label: "License permits hosting", detail: license ? `${license.spdx ?? "unknown"} — ${license.notes.join(" ")}` : "Not evaluated" },
    { key: "licenseApproved", ok: g.licenseApproved, label: "License reviewed by an administrator" },
    { key: "attribution", ok: !!g.attribution, label: "Attribution recorded", detail: g.attribution },
    {
      key: "build",
      ok: !playable || (!!g.currentVersionId && g.launchStatus === "ok"),
      label: playable ? "Browser build installed and launch test passed" : "No browser build (will be listed as not playable)",
      detail: playable ? `launch status: ${g.launchStatus}${g.launchError ? ` — ${g.launchError}` : ""}` : undefined,
    },
    { key: "metadata", ok: g.title.length > 0 && g.shortDescription.length > 0, label: "Title and description present" },
  ];
}

export async function platformStats() {
  const since = sql`now() - interval '7 days'`;
  const [[users], [newUsers], [games], byStatus, [sessions7], [playSeconds7], [reviews], [discussions], [openReports], [queued], [failedJobs], [online]] = await Promise.all([
    db.select({ n: count() }).from(schema.user),
    db.select({ n: count() }).from(schema.user).where(gt(schema.user.createdAt, since)),
    db.select({ n: count() }).from(schema.game),
    db.select({ status: schema.game.status, n: count() }).from(schema.game).groupBy(schema.game.status),
    db.select({ n: count() }).from(schema.playSession).where(gt(schema.playSession.startedAt, since)),
    db.select({ n: sql<number>`coalesce(sum(duration_seconds),0)::int` }).from(schema.playSession).where(gt(schema.playSession.startedAt, since)),
    db.select({ n: count() }).from(schema.review),
    db.select({ n: count() }).from(schema.discussion),
    db.select({ n: count() }).from(schema.moderationReport).where(eq(schema.moderationReport.status, "open")),
    db.select({ n: count() }).from(schema.syncJob).where(inArray(schema.syncJob.status, ["queued", "running"])),
    db.select({ n: count() }).from(schema.syncJob).where(and(eq(schema.syncJob.status, "failed"), gt(schema.syncJob.createdAt, since))),
    db.select({ n: count() }).from(schema.user).where(gt(schema.user.lastSeenAt, sql`now() - interval '3 minutes'`)),
  ]);
  const topGames = await db
    .select({ title: schema.game.title, slug: schema.game.slug, seconds: sql<number>`coalesce(sum(${schema.playSession.durationSeconds}),0)::int`, sessions: count() })
    .from(schema.playSession)
    .innerJoin(schema.game, eq(schema.game.id, schema.playSession.gameId))
    .where(gt(schema.playSession.startedAt, since))
    .groupBy(schema.game.id)
    .orderBy(desc(sql`sum(${schema.playSession.durationSeconds})`))
    .limit(5);
  return {
    users: users.n,
    newUsers: newUsers.n,
    online: online.n,
    games: games.n,
    byStatus: Object.fromEntries(byStatus.map((s) => [s.status, s.n])) as Record<string, number>,
    sessions7: sessions7.n,
    playHours7: Math.round((playSeconds7.n / 3600) * 10) / 10,
    reviews: reviews.n,
    discussions: discussions.n,
    openReports: openReports.n,
    queuedJobs: queued.n,
    failedJobs7: failedJobs.n,
    topGames,
  };
}

export async function reviewQueue(status: "pending_review" | "discovered" | "approved" | "rejected" | "delisted" | "all", opts: { q?: string; page?: number } = {}) {
  const page = Math.max(1, opts.page ?? 1);
  const pageSize = 30;
  const where = and(
    status === "all" ? undefined : eq(schema.game.status, status),
    opts.q ? sql`(${schema.game.title} ILIKE ${`%${opts.q}%`} OR ${schema.repository.fullName} ILIKE ${`%${opts.q}%`})` : undefined,
  );
  const rows = await db
    .select({ g: schema.game, r: schema.repository })
    .from(schema.game)
    .innerJoin(schema.repository, eq(schema.repository.id, schema.game.repositoryId))
    .where(where)
    .orderBy(desc(schema.repository.stars), asc(schema.game.title))
    .limit(pageSize)
    .offset((page - 1) * pageSize);
  const [{ n }] = await db.select({ n: count() }).from(schema.game).innerJoin(schema.repository, eq(schema.repository.id, schema.game.repositoryId)).where(where);
  return { items: rows.map(({ g, r }) => ({ game: g, repo: r, readiness: publishReadiness(g, r) })), total: n, page, pages: Math.max(1, Math.ceil(n / pageSize)) };
}

export async function setGameStatus(admin: Viewer, gameId: string, status: "approved" | "rejected" | "pending_review" | "delisted", notes?: string, opts: { force?: boolean } = {}) {
  const g = await db.query.game.findFirst({ where: eq(schema.game.id, gameId), with: { repository: true } });
  if (!g) throw new HttpError(404, "Game not found");
  if (status === "approved" && !opts.force) {
    const missing = publishReadiness(g, g.repository).filter((i) => !i.ok);
    if (missing.length) throw new HttpError(409, `Publishing requirements not met: ${missing.map((m) => m.label).join("; ")}`);
  }
  await db
    .update(schema.game)
    .set({ status, reviewNotes: notes ?? g.reviewNotes, reviewedById: admin.id, reviewedAt: new Date(), publishedAt: status === "approved" ? (g.publishedAt ?? new Date()) : g.publishedAt })
    .where(eq(schema.game.id, gameId));
  if (status === "approved" && g.adapter !== "none" && !g.currentVersionId) {
    const v = await db.query.gameVersion.findFirst({ where: eq(schema.gameVersion.gameId, gameId), orderBy: desc(schema.gameVersion.createdAt) });
    if (v) await enqueueJob("install_build", { gameId, versionId: v.id }, { createdById: admin.id });
  }
  invalidateCatalog();
  if (status === "approved" || status === "rejected") await onGameReviewed(gameId, status, notes);
  return { status };
}

export async function approveLicense(gameId: string, approved: boolean, adminSpdx?: string | null) {
  const g = await db.query.game.findFirst({ where: eq(schema.game.id, gameId), with: { repository: true } });
  if (!g) throw new HttpError(404, "Game not found");
  if (adminSpdx !== undefined) {
    const check = evaluateLicense({ githubSpdx: g.repository.licenseSpdx, licenseText: g.repository.licenseText, adminSpdx: adminSpdx || null });
    const final = adminSpdx ? check : evaluateLicense({ githubSpdx: g.repository.licenseSpdx, licenseText: g.repository.licenseText });
    await db.update(schema.repository).set({ licenseCheck: final, licenseSpdx: final.spdx, licenseName: licenseName(final.spdx) }).where(eq(schema.repository.id, g.repositoryId));
    if (approved && !final.permitsRedistribution) throw new HttpError(409, `${final.spdx ?? "This license"} does not permit hosting.`);
  } else if (approved && !g.repository.licenseCheck?.permitsRedistribution) {
    throw new HttpError(409, "The detected license does not permit hosting. Set the correct license first if detection was wrong.");
  }
  await db.update(schema.game).set({ licenseApproved: approved }).where(eq(schema.game.id, gameId));
  return { ok: true };
}

export async function updateGameMetadata(
  gameId: string,
  patch: {
    title?: string;
    shortDescription?: string;
    developer?: string;
    featuredRank?: number | null;
    genres?: string[];
    tags?: string[];
    controls?: { action: string; keys: string }[];
    licenseNote?: string;
    launchConfig?: Record<string, unknown> | null;
    adapter?: string;
    unlock?: boolean;
  },
) {
  const g = await db.query.game.findFirst({ where: eq(schema.game.id, gameId) });
  if (!g) throw new HttpError(404, "Game not found");
  const set: Partial<typeof schema.game.$inferInsert> = { metadataLocked: patch.unlock ? false : true };
  if (patch.title !== undefined) set.title = patch.title.trim().slice(0, 80);
  if (patch.shortDescription !== undefined) set.shortDescription = patch.shortDescription.trim().slice(0, 300);
  if (patch.developer !== undefined) set.developer = patch.developer.trim().slice(0, 80);
  if (patch.featuredRank !== undefined) set.featuredRank = patch.featuredRank;
  if (patch.controls !== undefined) set.controls = patch.controls.length ? { source: "curated", items: patch.controls } : null;
  if (patch.licenseNote !== undefined) set.licenseNote = patch.licenseNote;
  if (patch.adapter !== undefined) set.adapter = patch.adapter;
  if (patch.launchConfig !== undefined) set.launchConfig = patch.launchConfig as never;
  await db.update(schema.game).set(set).where(eq(schema.game.id, gameId));
  for (const [kind, names] of [
    ["genre", patch.genres],
    ["tag", patch.tags],
  ] as const) {
    if (!names) continue;
    const table = kind === "genre" ? schema.genre : schema.tag;
    const rows = [...new Set(names.map((n) => n.trim()).filter(Boolean))].map((name) => ({ name, slug: slugify(name) }));
    if (rows.length) await db.insert(table).values(rows).onConflictDoNothing({ target: table.slug });
    const found = rows.length ? await db.select().from(table).where(inArray(table.slug, rows.map((r) => r.slug))) : [];
    if (kind === "genre") {
      await db.delete(schema.gameGenre).where(eq(schema.gameGenre.gameId, gameId));
      if (found.length) await db.insert(schema.gameGenre).values(found.map((f) => ({ gameId, genreId: f.id })));
    } else {
      await db.delete(schema.gameTag).where(eq(schema.gameTag.gameId, gameId));
      if (found.length) await db.insert(schema.gameTag).values(found.map((f, i) => ({ gameId, tagId: f.id, weight: 1 - i * 0.02 })));
    }
  }
  invalidateCatalog();
  return { ok: true };
}

const ALLOWED_ART_HOSTS = /^https:\/\/(raw\.githubusercontent\.com|user-images\.githubusercontent\.com|github\.com\/user-attachments|repository-images\.githubusercontent\.com)\//;

export async function addArtwork(gameId: string, input: { url: string; kind: "screenshot" | "banner" | "logo" | "cover"; attribution: string; license?: string | null }) {
  if (!ALLOWED_ART_HOSTS.test(input.url) && !input.url.startsWith("/media/")) {
    throw new HttpError(400, "Artwork must come from the project's GitHub-hosted files (raw.githubusercontent.com or GitHub attachments) or an upload.");
  }
  if (!input.attribution.trim()) throw new HttpError(400, "Attribution is required for every image.");
  const [{ max }] = await db.select({ max: sql<number>`coalesce(max(position),0)::int` }).from(schema.gameAsset).where(eq(schema.gameAsset.gameId, gameId));
  const [row] = await db
    .insert(schema.gameAsset)
    .values({ gameId, kind: input.kind, url: input.url, attribution: input.attribution.trim(), license: input.license ?? null, origin: "admin", position: max + 1 })
    .returning();
  invalidateCatalog();
  return row;
}

export async function updateArtwork(assetId: string, patch: { hidden?: boolean; kind?: "screenshot" | "banner" | "logo" | "cover"; position?: number; attribution?: string }) {
  await db.update(schema.gameAsset).set(patch).where(eq(schema.gameAsset.id, assetId));
  invalidateCatalog();
  return { ok: true };
}

export async function deleteArtwork(assetId: string) {
  await db.delete(schema.gameAsset).where(eq(schema.gameAsset.id, assetId));
  invalidateCatalog();
  return { ok: true };
}

/* ── reports ─────────────────────────────── */

async function reportTargetPreview(type: string, id: string) {
  switch (type) {
    case "review": {
      const r = await db.query.review.findFirst({ where: eq(schema.review.id, id), with: { user: true, game: true } });
      return r ? { text: r.body, author: r.user.username, link: `/game/${r.game.slug}#reviews`, hidden: r.hidden } : null;
    }
    case "discussion": {
      const d = await db.query.discussion.findFirst({ where: eq(schema.discussion.id, id), with: { author: true } });
      return d ? { text: `${d.title}\n\n${d.body}`, author: d.author?.username ?? "deleted", link: `/community/discussions/${d.id}`, hidden: d.hidden } : null;
    }
    case "reply": {
      const r = await db.query.reply.findFirst({ where: eq(schema.reply.id, id), with: { author: true } });
      return r ? { text: r.body, author: r.author?.username ?? "deleted", link: `/community/discussions/${r.discussionId}`, hidden: r.hidden } : null;
    }
    case "screenshot": {
      const s = await db.query.screenshot.findFirst({ where: eq(schema.screenshot.id, id) });
      return s ? { text: s.caption || "(screenshot)", author: s.userId, link: s.filePath, hidden: s.hidden } : null;
    }
    case "user": {
      const u = await db.query.user.findFirst({ where: eq(schema.user.id, id) });
      return u ? { text: `${u.name} (@${u.username})\n${u.bio}`, author: u.username, link: `/profile/${u.username}`, hidden: false } : null;
    }
    case "message": {
      const m = await db.query.directMessage.findFirst({ where: eq(schema.directMessage.id, id) });
      return m ? { text: m.body, author: m.senderId, link: null, hidden: false } : null;
    }
  }
  return null;
}

export async function listReports(status: "open" | "resolved" | "dismissed" = "open") {
  const rows = await db
    .select({ r: schema.moderationReport, reporter: { username: schema.user.username } })
    .from(schema.moderationReport)
    .leftJoin(schema.user, eq(schema.user.id, schema.moderationReport.reporterId))
    .where(eq(schema.moderationReport.status, status))
    .orderBy(desc(schema.moderationReport.createdAt))
    .limit(100);
  return Promise.all(rows.map(async ({ r, reporter }) => ({ ...r, reporter: reporter?.username ?? null, target: await reportTargetPreview(r.targetType, r.targetId) })));
}

export async function resolveReport(admin: Viewer, reportId: string, action: "hide" | "dismiss" | "delete", resolution?: string) {
  const r = await db.query.moderationReport.findFirst({ where: eq(schema.moderationReport.id, reportId) });
  if (!r) throw new HttpError(404, "Report not found");
  if (action !== "dismiss") {
    const hide = action === "hide";
    switch (r.targetType) {
      case "review": {
        const rev = await db.query.review.findFirst({ where: eq(schema.review.id, r.targetId) });
        if (hide) await db.update(schema.review).set({ hidden: true }).where(eq(schema.review.id, r.targetId));
        else await db.delete(schema.review).where(eq(schema.review.id, r.targetId));
        if (rev) await refreshReviewSummary(rev.gameId);
        break;
      }
      case "discussion":
        if (hide) await db.update(schema.discussion).set({ hidden: true }).where(eq(schema.discussion.id, r.targetId));
        else await db.delete(schema.discussion).where(eq(schema.discussion.id, r.targetId));
        break;
      case "reply":
        if (hide) await db.update(schema.reply).set({ hidden: true }).where(eq(schema.reply.id, r.targetId));
        else await db.delete(schema.reply).where(eq(schema.reply.id, r.targetId));
        break;
      case "screenshot":
        if (hide) await db.update(schema.screenshot).set({ hidden: true }).where(eq(schema.screenshot.id, r.targetId));
        else await db.delete(schema.screenshot).where(eq(schema.screenshot.id, r.targetId));
        break;
      case "message":
        await db.delete(schema.directMessage).where(eq(schema.directMessage.id, r.targetId));
        break;
      case "user":
        await db.update(schema.user).set({ bio: "", profileVisibility: "private" }).where(eq(schema.user.id, r.targetId));
        break;
    }
  }
  await db
    .update(schema.moderationReport)
    .set({ status: action === "dismiss" ? "dismissed" : "resolved", resolvedById: admin.id, resolution: resolution ?? action, resolvedAt: new Date() })
    .where(and(eq(schema.moderationReport.targetType, r.targetType), eq(schema.moderationReport.targetId, r.targetId), eq(schema.moderationReport.status, "open")));
  if (r.reporterId) {
    await notify(r.reporterId, {
      type: "report_resolved",
      title: "Thanks for your report",
      body: action === "dismiss" ? "A moderator reviewed it and took no action." : "A moderator reviewed it and removed the content.",
    });
  }
  return { ok: true };
}

export async function recentJobs(limit = 50) {
  return db.select().from(schema.syncJob).orderBy(desc(schema.syncJob.createdAt)).limit(limit);
}
