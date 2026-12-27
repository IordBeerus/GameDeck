/**
 * Game submissions: a signed-in user suggests a GitHub repository. The repository goes through the
 * same pipeline as discovered games (snapshot, classification, license gate) and, when eligible,
 * waits in the admin review queue. Nothing is published without an administrator.
 */
import { and, desc, eq, gte, inArray, sql } from "drizzle-orm";
import { db, schema } from "@/server/db";
import { enqueueJob } from "@/server/jobs/queue";
import { ingestSnapshot } from "@/server/modules/catalog/ingest";
import { invalidateCatalog } from "@/server/modules/catalog/cache";
import { GitHubClient } from "@/server/modules/github/client";
import { fetchRepoSnapshot, type RepoSnapshot } from "@/server/modules/github/snapshot";
import { notify } from "@/server/modules/notifications";
import { HttpError, type Viewer } from "@/server/session";

export const SUBMISSIONS_PER_DAY = 5;
export type SubmissionStatus = "queued" | "checking" | "in_review" | "approved" | "rejected" | "not_eligible" | "failed";

/** Accepts "owner/repo" or any github.com URL inside a repository. Returns "owner/repo". */
export function parseRepoInput(input: string): string {
  const s = input.trim().replace(/\.git$/i, "").replace(/\/+$/, "");
  const url = s.match(/^(?:https?:\/\/)?(?:www\.)?github\.com\/([A-Za-z0-9-]+)\/([A-Za-z0-9._-]+)/i);
  const short = s.match(/^([A-Za-z0-9-]+)\/([A-Za-z0-9._-]+)$/);
  const m = url ?? short;
  if (!m) throw new HttpError(400, "Enter a GitHub repository link, like https://github.com/owner/game, or owner/game.");
  const [owner, repo] = [m[1], m[2].replace(/\.git$/i, "")];
  if (repo === "." || repo === "..") throw new HttpError(400, "That isn't a repository name.");
  return `${owner}/${repo}`;
}

export async function createSubmission(viewer: Viewer, input: string, note = "") {
  const fullName = parseRepoInput(input);
  const since = new Date(Date.now() - 24 * 3600_000);
  const [{ n }] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(schema.gameSubmission)
    .where(and(eq(schema.gameSubmission.userId, viewer.id), gte(schema.gameSubmission.createdAt, since)));
  if (n >= SUBMISSIONS_PER_DAY) throw new HttpError(429, `You can submit up to ${SUBMISSIONS_PER_DAY} games a day. Try again tomorrow.`);

  const existing = await db
    .select({ gameId: schema.game.id, slug: schema.game.slug, title: schema.game.title, status: schema.game.status })
    .from(schema.repository)
    .innerJoin(schema.game, eq(schema.game.repositoryId, schema.repository.id))
    .where(sql`lower(${schema.repository.fullName}) = lower(${fullName})`)
    .limit(1);
  const game = existing[0];
  if (game?.status === "approved") {
    return { submission: null, duplicate: { slug: game.slug, title: game.title }, message: `${game.title} is already on GameDeck.` };
  }
  const mine = await db.query.gameSubmission.findFirst({
    where: and(eq(schema.gameSubmission.userId, viewer.id), sql`lower(${schema.gameSubmission.repoFullName}) = lower(${fullName})`, inArray(schema.gameSubmission.status, ["queued", "checking", "in_review"])),
  });
  if (mine) return { submission: mine, duplicate: null, message: "You've already submitted this repository; it's still being checked or reviewed." };

  const cleanNote = note.trim().slice(0, 500);
  if (game?.status === "pending_review") {
    const [row] = await db
      .insert(schema.gameSubmission)
      .values({ userId: viewer.id, repoFullName: fullName, note: cleanNote, status: "in_review", gameId: game.gameId, message: "Someone suggested this game already; it's waiting for an administrator's review." })
      .returning();
    await appendReviewNote(game.gameId, viewer, cleanNote);
    return { submission: row, duplicate: null, message: row.message };
  }
  const [row] = await db.insert(schema.gameSubmission).values({ userId: viewer.id, repoFullName: fullName, note: cleanNote }).returning();
  await enqueueJob("process_submission", { submissionId: row.id }, { createdById: viewer.id, maxAttempts: 2 });
  return { submission: row, duplicate: null, message: "Thanks! GameDeck will check the repository's license and look for a playable build." };
}

async function appendReviewNote(gameId: string, viewer: Viewer, note: string) {
  const line = `Submitted by @${viewer.username ?? viewer.name}${note ? `: “${note}”` : "."}`;
  await db
    .update(schema.game)
    .set({ reviewNotes: sql`CASE WHEN coalesce(${schema.game.reviewNotes}, '') = '' THEN ${line} ELSE ${schema.game.reviewNotes} || E'\\n' || ${line} END` })
    .where(eq(schema.game.id, gameId));
}

async function setSubmission(id: string, patch: Partial<typeof schema.gameSubmission.$inferInsert>) {
  const [row] = await db
    .update(schema.gameSubmission)
    .set({ ...patch, updatedAt: new Date() })
    .where(eq(schema.gameSubmission.id, id))
    .returning();
  return row;
}

/** Explains in plain words why an ingested repository can't go to review. */
async function ineligibleReason(gameId: string) {
  const g = await db.query.game.findFirst({ where: eq(schema.game.id, gameId), with: { repository: true } });
  if (!g) return "The repository couldn't be checked.";
  const lic = g.repository.licenseCheck;
  if (!lic?.permitsRedistribution) {
    const what = lic?.spdx ? `Its license (${lic.spdx}) doesn't allow GameDeck to host it` : "It has no license GameDeck can recognize, so GameDeck may not host it";
    return `${what}. ${lic?.notes?.[0] ?? ""}`.trim();
  }
  if (g.adapter === "none") return g.launchError ?? "GameDeck couldn't find a build it can play: an HTML5 game with its own index.html, or an NES / Game Boy ROM.";
  return "The repository doesn't meet GameDeck's requirements.";
}

type Fetcher = (fullName: string) => Promise<RepoSnapshot | null>;
const defaultFetcher: Fetcher = (fullName) => fetchRepoSnapshot(new GitHubClient(), fullName, "submission");

/** Runs in the worker (process_submission job). `fetchSnapshot` is replaceable for tests. */
export async function processSubmission(id: string, fetchSnapshot: Fetcher = defaultFetcher) {
  const sub = await db.query.gameSubmission.findFirst({ where: eq(schema.gameSubmission.id, id), with: { user: true } });
  if (!sub) return null;
  await setSubmission(id, { status: "checking" });
  let snap: RepoSnapshot | null;
  try {
    snap = await fetchSnapshot(sub.repoFullName);
  } catch (err) {
    // Rate limits and network errors: let the job retry, then report.
    await setSubmission(id, { status: "queued" });
    throw err;
  }
  if (!snap) {
    const row = await setSubmission(id, { status: "failed", message: "The repository doesn't exist or isn't public." });
    await notifySubmitter(row, sub.userId);
    return row;
  }
  const result = await ingestSnapshot(snap);
  invalidateCatalog();
  let row;
  if (result.status === "pending_review") {
    await appendReviewNote(result.gameId, sub.user, sub.note);
    row = await setSubmission(id, { status: "in_review", gameId: result.gameId, message: "It passed the automatic checks and is waiting for an administrator's review." });
  } else if (result.status === "approved") {
    row = await setSubmission(id, { status: "approved", gameId: result.gameId, message: "It's already on GameDeck." });
  } else {
    row = await setSubmission(id, { status: "not_eligible", gameId: result.gameId, message: await ineligibleReason(result.gameId) });
  }
  await notifySubmitter(row, sub.userId);
  return row;
}

async function notifySubmitter(row: typeof schema.gameSubmission.$inferSelect, userId: string) {
  const game = row.gameId ? await db.query.game.findFirst({ where: eq(schema.game.id, row.gameId), columns: { slug: true, title: true, status: true } }) : null;
  const name = game?.title ?? row.repoFullName;
  const titles: Record<string, string> = {
    in_review: `${name} is waiting for review`,
    approved: `${name} is now on GameDeck`,
    rejected: `${name} wasn't accepted`,
    not_eligible: `${name} can't be added`,
    failed: `${row.repoFullName} couldn't be checked`,
  };
  if (!titles[row.status]) return;
  await notify(userId, {
    type: "submission",
    title: titles[row.status],
    body: row.message ?? "",
    link: row.status === "approved" && game ? `/game/${game.slug}` : "/submit",
    data: { submissionId: row.id },
  });
}

/** Called when an administrator publishes or rejects a game, to close the submissions that point at it. */
export async function onGameReviewed(gameId: string, status: "approved" | "rejected", notes?: string | null) {
  const open = await db
    .select()
    .from(schema.gameSubmission)
    .where(and(eq(schema.gameSubmission.gameId, gameId), inArray(schema.gameSubmission.status, ["in_review", "queued", "checking"])));
  for (const s of open) {
    const row = await setSubmission(s.id, {
      status,
      message: status === "approved" ? "An administrator published it. Thanks for the suggestion!" : notes?.trim() ? `An administrator didn't accept it: ${notes.trim()}` : "An administrator didn't accept it.",
    });
    await notifySubmitter(row, s.userId);
  }
}

export async function listSubmissions(viewer: Viewer) {
  return db
    .select({
      id: schema.gameSubmission.id,
      repoFullName: schema.gameSubmission.repoFullName,
      note: schema.gameSubmission.note,
      status: schema.gameSubmission.status,
      message: schema.gameSubmission.message,
      createdAt: schema.gameSubmission.createdAt,
      updatedAt: schema.gameSubmission.updatedAt,
      gameSlug: schema.game.slug,
      gameTitle: schema.game.title,
      gameStatus: schema.game.status,
    })
    .from(schema.gameSubmission)
    .leftJoin(schema.game, eq(schema.game.id, schema.gameSubmission.gameId))
    .where(eq(schema.gameSubmission.userId, viewer.id))
    .orderBy(desc(schema.gameSubmission.createdAt))
    .limit(50);
}

/** Admin view: recent submissions across users. */
export async function recentSubmissions(limit = 50) {
  return db
    .select({
      id: schema.gameSubmission.id,
      repoFullName: schema.gameSubmission.repoFullName,
      note: schema.gameSubmission.note,
      status: schema.gameSubmission.status,
      message: schema.gameSubmission.message,
      createdAt: schema.gameSubmission.createdAt,
      username: schema.user.username,
      gameId: schema.game.id,
      gameTitle: schema.game.title,
    })
    .from(schema.gameSubmission)
    .innerJoin(schema.user, eq(schema.user.id, schema.gameSubmission.userId))
    .leftJoin(schema.game, eq(schema.game.id, schema.gameSubmission.gameId))
    .orderBy(desc(schema.gameSubmission.createdAt))
    .limit(limit);
}
