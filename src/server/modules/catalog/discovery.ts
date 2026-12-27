import { asc, eq, inArray, isNull, lt, or, sql } from "drizzle-orm";
import { db, schema } from "@/server/db";
import { env } from "@/server/env";
import { GitHubClient, GitHubRateLimitError } from "@/server/modules/github/client";
import { fetchRepoSnapshot } from "@/server/modules/github/snapshot";
import { ingestSnapshot } from "./ingest";

/** Built-in GitHub search queries: HTML5 browser games and retro homebrew only. */
export const DISCOVERY_QUERIES = [
  "topic:html5-game fork:false",
  "topic:browser-game fork:false",
  "topic:javascript-game fork:false",
  "topic:canvas-game fork:false",
  "topic:js13k fork:false",
  "topic:webgl-game fork:false",
  "topic:phaser3 topic:game fork:false",
  "topic:retro-game language:JavaScript fork:false",
  "topic:nes-homebrew fork:false",
  "topic:homebrew topic:nes fork:false",
  "topic:gameboy topic:homebrew fork:false",
  "topic:gb-homebrew fork:false",
  "topic:gbdk topic:game fork:false",
  "topic:unity-webgl fork:false",
  "topic:unity-game topic:webgl fork:false",
];

type Cursor = { query: number; page: number };
type Log = (line: string, progress?: number) => Promise<void> | void;

async function getSetting<T>(key: string, fallback: T): Promise<T> {
  const row = await db.query.appSetting.findFirst({ where: eq(schema.appSetting.key, key) });
  return (row?.value as T) ?? fallback;
}
export async function setSetting(key: string, value: unknown) {
  await db.insert(schema.appSetting).values({ key, value }).onConflictDoUpdate({ target: schema.appSetting.key, set: { value } });
}
export { getSetting };

/**
 * Incremental discovery: each run continues from a stored cursor through the query list,
 * so repeated scheduled runs walk progressively deeper into search results instead of
 * re-reading page 1. Already-known repositories are skipped unless stale.
 */
export async function runDiscovery(opts: { limit?: number; log?: Log; client?: GitHubClient } = {}) {
  const client = opts.client ?? new GitHubClient();
  const log = opts.log ?? (() => {});
  const limit = opts.limit ?? env.githubDiscoveryLimit;
  const queries = [...DISCOVERY_QUERIES, ...env.githubExtraQueries];
  let cursor = await getSetting<Cursor>("discovery.cursor", { query: 0, page: 1 });
  const stats = { inspected: 0, created: 0, updated: 0, skipped: 0, pendingReview: 0, unsupported: 0, errors: 0, requests: 0 };

  if (!env.githubToken) await log("No GITHUB_TOKEN configured: GitHub allows 60 requests/hour, so discovery will be slow.");

  try {
    let emptyPages = 0;
    while (stats.inspected < limit && emptyPages < queries.length) {
      const q = queries[cursor.query % queries.length];
      await log(`Searching “${q}” (page ${cursor.page})`, Math.round((stats.inspected / limit) * 90));
      const res = await client.searchRepositories(q, cursor.page, 30);
      const items = res.data?.items ?? [];
      const advance = () => {
        cursor = items.length < 30 || cursor.page >= 10 ? { query: (cursor.query + 1) % queries.length, page: 1 } : { query: cursor.query, page: cursor.page + 1 };
      };
      if (!items.length) {
        emptyPages++;
        advance();
        continue;
      }
      emptyPages = 0;
      const known = await db
        .select({ fullName: schema.repository.fullName, lastSyncedAt: schema.repository.lastSyncedAt })
        .from(schema.repository)
        .where(inArray(schema.repository.fullName, items.map((i) => i.full_name)));
      const knownMap = new Map(known.map((k) => [k.fullName, k.lastSyncedAt]));
      for (const item of items) {
        if (stats.inspected >= limit) break;
        const last = knownMap.get(item.full_name);
        if (item.fork || item.disabled || (last && Date.now() - last.getTime() < 24 * 3600_000)) {
          stats.skipped++;
          continue;
        }
        stats.inspected++;
        try {
          const snap = await fetchRepoSnapshot(client, item.full_name, `search:${q}`);
          if (!snap) continue;
          const r = await ingestSnapshot(snap);
          if (r.created) stats.created++;
          else stats.updated++;
          if (r.status === "pending_review") stats.pendingReview++;
          if (r.classification.adapter === "none") stats.unsupported++;
          await log(`${item.full_name}: ${r.classification.adapter === "none" ? `unsupported (${r.classification.unsupportedReason})` : `${r.classification.adapter} → ${r.status}`}`);
        } catch (err) {
          if (err instanceof GitHubRateLimitError) throw err;
          stats.errors++;
          await log(`${item.full_name}: error ${(err as Error).message}`);
          await db.update(schema.repository).set({ syncError: (err as Error).message }).where(eq(schema.repository.fullName, item.full_name));
        }
      }
      advance();
      await setSetting("discovery.cursor", cursor);
    }
  } finally {
    stats.requests = client.requests;
    await setSetting("discovery.cursor", cursor);
    await setSetting("discovery.lastRun", { at: new Date().toISOString(), stats });
  }
  return stats;
}

/** Re-sync one repository (conditional requests make unchanged repos nearly free). */
export async function refreshRepository(fullName: string, client = new GitHubClient()) {
  const snap = await fetchRepoSnapshot(client, fullName, "refresh");
  if (!snap) {
    await db.update(schema.repository).set({ syncError: "Repository no longer exists or is private", lastSyncedAt: new Date() }).where(eq(schema.repository.fullName, fullName));
    const repo = await db.query.repository.findFirst({ where: eq(schema.repository.fullName, fullName) });
    if (repo) await db.update(schema.game).set({ status: "delisted", reviewNotes: "Delisted automatically: repository is gone." }).where(eq(schema.game.repositoryId, repo.id));
    return null;
  }
  return ingestSnapshot(snap);
}

/** Repositories due for a refresh: published/pending games first, then the rest. */
export async function staleRepositories(olderThanHours: number, limit = 200) {
  const cutoff = new Date(Date.now() - olderThanHours * 3600_000);
  return db
    .select({ fullName: schema.repository.fullName, status: schema.game.status })
    .from(schema.repository)
    .leftJoin(schema.game, eq(schema.game.repositoryId, schema.repository.id))
    .where(or(isNull(schema.repository.lastSyncedAt), lt(schema.repository.lastSyncedAt, cutoff)))
    .orderBy(sql`CASE ${schema.game.status} WHEN 'approved' THEN 0 WHEN 'pending_review' THEN 1 ELSE 2 END`, asc(schema.repository.lastSyncedAt))
    .limit(limit);
}
