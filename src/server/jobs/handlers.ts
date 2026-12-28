import { and, eq, lt, sql } from "drizzle-orm";
import { db, schema } from "@/server/db";
import { env } from "@/server/env";
import { refreshRepository, runDiscovery, staleRepositories } from "@/server/modules/catalog/discovery";
import { processSubmission } from "@/server/modules/submissions";
import { GitHubClient, GitHubRateLimitError } from "@/server/modules/github/client";
import { captureScreenshots, checkLaunch } from "@/server/modules/launch/check";
import { installBuild } from "@/server/modules/launch/install";
import { appendJobLog, enqueueJob, type JobType } from "./queue";

export type JobContext = { jobId: string; payload: Record<string, unknown>; log: (line: string, progress?: number) => Promise<void> };
type Handler = (ctx: JobContext) => Promise<Record<string, unknown>>;

export const handlers: Record<JobType, Handler> = {
  async discover({ payload, log }) {
    return runDiscovery({ limit: Number(payload.limit ?? env.githubDiscoveryLimit), log });
  },

  async refresh_all({ payload, log }) {
    const repos = await staleRepositories(Number(payload.olderThanHours ?? env.syncRefreshEveryHours), Number(payload.limit ?? 200));
    const client = new GitHubClient();
    let refreshed = 0;
    let failed = 0;
    for (const [i, r] of repos.entries()) {
      try {
        await refreshRepository(r.fullName, client);
        refreshed++;
      } catch (err) {
        if (err instanceof GitHubRateLimitError) throw err;
        failed++;
        await log(`${r.fullName}: ${(err as Error).message}`);
      }
      if (i % 5 === 0) await log(`Refreshed ${i + 1}/${repos.length}`, Math.round(((i + 1) / repos.length) * 100));
    }
    return { refreshed, failed, requests: client.requests, notModified: client.cacheHits };
  },

  async refresh_repo({ payload, log }) {
    const fullName = String(payload.fullName);
    const r = await refreshRepository(fullName);
    await log(r ? `${fullName}: ${r.status}${r.newBuild ? " (new build queued)" : ""}` : `${fullName}: not found`);
    return { result: r ? { status: r.status, newBuild: r.newBuild } : null };
  },

  async process_submission({ payload, log }) {
    const row = await processSubmission(String(payload.submissionId));
    await log(row ? `${row.repoFullName}: ${row.status}${row.message ? ` (${row.message})` : ""}` : "Submission not found");
    return { status: row?.status ?? null };
  },

  async check_updates(ctx) {
    // Updates are detected by refreshing published games: a new release tag or branch head creates a new version.
    return handlers.refresh_all({ ...ctx, payload: { olderThanHours: 0, limit: 500, ...ctx.payload } });
  },

  async install_build({ payload, log }) {
    const result = await installBuild(String(payload.gameId), String(payload.versionId), log);
    await enqueueJob("check_launch", { gameId: payload.gameId });
    return result;
  },

  async check_launch({ payload, log }) {
    const result = await checkLaunch(String(payload.gameId), log);
    for (const c of result.checks) await log(`${c.ok ? "✓" : "✗"} ${c.name}: ${c.detail}`);
    for (const w of result.warnings) await log(`! ${w}`);
    // Servers without a browser set SCREENSHOT_CAPTURE=false so these jobs don't pile up as failures.
    if (result.status === "ok" && payload.capture !== false && process.env.SCREENSHOT_CAPTURE !== "false") {
      const hasCaptures = await db.query.gameAsset.findFirst({ where: and(eq(schema.gameAsset.gameId, String(payload.gameId)), eq(schema.gameAsset.origin, "capture")) });
      if (!hasCaptures) await enqueueJob("capture_screenshots", { gameId: payload.gameId });
    }
    return result;
  },

  async capture_screenshots({ payload, log }) {
    return captureScreenshots(String(payload.gameId), log);
  },

  async cleanup_sessions() {
    const res = await db
      .update(schema.playSession)
      .set({ status: "ended", endedAt: sql`${schema.playSession.lastHeartbeatAt}` })
      .where(and(eq(schema.playSession.status, "active"), lt(schema.playSession.lastHeartbeatAt, new Date(Date.now() - 3 * 60_000))))
      .returning({ id: schema.playSession.id });
    return { closed: res.length };
  },
};

export async function runJob(job: typeof schema.syncJob.$inferSelect) {
  const handler = handlers[job.type as JobType];
  if (!handler) throw new Error(`Unknown job type ${job.type}`);
  const log = (line: string, progress?: number) => appendJobLog(job.id, line, progress);
  return handler({ jobId: job.id, payload: job.payload, log });
}
