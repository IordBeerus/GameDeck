import { and, eq, inArray, sql } from "drizzle-orm";
import { db, schema } from "@/server/db";

export type JobType =
  | "discover"
  | "refresh_all"
  | "refresh_repo"
  | "install_build"
  | "check_launch"
  | "capture_screenshots"
  | "check_updates"
  | "cleanup_sessions"
  | "process_submission";

export const JOB_LABELS: Record<JobType, string> = {
  discover: "Discover new games on GitHub",
  refresh_all: "Refresh all catalog repositories",
  refresh_repo: "Refresh one repository",
  install_build: "Install game build",
  check_launch: "Test browser launch",
  capture_screenshots: "Capture store screenshots",
  check_updates: "Check for game updates",
  cleanup_sessions: "Close stale play sessions",
  process_submission: "Check a game submitted by a user",
};

/** Enqueue a job. When `dedupeKey` matches a queued/running job of the same type, the existing job is returned. */
export async function enqueueJob(
  type: JobType,
  payload: Record<string, unknown> = {},
  opts: { runAt?: Date; createdById?: string | null; maxAttempts?: number; dedupe?: boolean } = {},
) {
  if (opts.dedupe !== false) {
    const existing = await db
      .select()
      .from(schema.syncJob)
      .where(
        and(
          eq(schema.syncJob.type, type),
          inArray(schema.syncJob.status, ["queued", "running"]),
          sql`${schema.syncJob.payload} = ${JSON.stringify(payload)}::jsonb`,
        ),
      )
      .limit(1);
    if (existing[0]) return existing[0];
  }
  const [job] = await db
    .insert(schema.syncJob)
    .values({
      type,
      payload,
      runAt: opts.runAt ?? new Date(),
      createdById: opts.createdById ?? null,
      maxAttempts: opts.maxAttempts ?? 3,
    })
    .returning();
  return job;
}

/** Atomically claim the next runnable job (FOR UPDATE SKIP LOCKED lets several workers run safely). */
export async function claimNextJob(workerId: string) {
  const res = await db.execute<{ id: string }>(sql`
    UPDATE sync_job SET status = 'running', started_at = now(), attempts = attempts + 1, locked_by = ${workerId}
    WHERE id = (
      SELECT id FROM sync_job
      WHERE status = 'queued' AND run_at <= now()
      ORDER BY run_at ASC, created_at ASC
      FOR UPDATE SKIP LOCKED
      LIMIT 1
    )
    RETURNING id`);
  const id = res.rows[0]?.id;
  if (!id) return null;
  return (await db.query.syncJob.findFirst({ where: eq(schema.syncJob.id, id) })) ?? null;
}

export async function appendJobLog(jobId: string, line: string, progress?: number) {
  const stamped = `[${new Date().toISOString().slice(11, 19)}] ${line}\n`;
  await db
    .update(schema.syncJob)
    .set({ log: sql`right(${schema.syncJob.log} || ${stamped}, 20000)`, ...(progress !== undefined ? { progress } : {}) })
    .where(eq(schema.syncJob.id, jobId));
}

export async function completeJob(jobId: string, result: Record<string, unknown>) {
  await db.update(schema.syncJob).set({ status: "succeeded", result, progress: 100, finishedAt: new Date(), lockedBy: null }).where(eq(schema.syncJob.id, jobId));
}

export async function failJob(jobId: string, error: string, opts: { retryAt?: Date; final?: boolean } = {}) {
  const job = await db.query.syncJob.findFirst({ where: eq(schema.syncJob.id, jobId) });
  if (!job) return;
  const canRetry = !opts.final && job.attempts < job.maxAttempts;
  const backoffMs = Math.min(60 * 60_000, 30_000 * 2 ** (job.attempts - 1));
  await db
    .update(schema.syncJob)
    .set(
      canRetry
        ? { status: "queued", error, runAt: opts.retryAt ?? new Date(Date.now() + backoffMs), lockedBy: null }
        : { status: "failed", error, finishedAt: new Date(), lockedBy: null },
    )
    .where(eq(schema.syncJob.id, jobId));
}

/** Jobs left "running" by a crashed worker are put back in the queue. */
export async function requeueStaleJobs(olderThanMinutes = 30) {
  await db.execute(sql`
    UPDATE sync_job SET status = 'queued', locked_by = NULL, run_at = now()
    WHERE status = 'running' AND started_at < now() - make_interval(mins => ${olderThanMinutes})`);
}
