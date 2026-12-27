/**
 * GameDeck background worker: runs catalog sync jobs from the sync_job table and
 * enqueues scheduled discovery/refresh runs. Safe to run several instances.
 */
import "../../scripts/load-env";
import os from "node:os";
import { db, pool, schema } from "../server/db";
import { env } from "../server/env";
import { getSetting, setSetting } from "../server/modules/catalog/discovery";
import { GitHubRateLimitError } from "../server/modules/github/client";
import { runJob } from "../server/jobs/handlers";
import { claimNextJob, completeJob, enqueueJob, failJob, requeueStaleJobs } from "../server/jobs/queue";
import { sql } from "drizzle-orm";

const workerId = `${os.hostname()}:${process.pid}`;
let stopping = false;

type Schedule = { discover?: string; refresh?: string; cleanup?: string };

async function schedule() {
  const enabled = await getSetting<boolean>("schedule.enabled", env.syncScheduleEnabled);
  const last = await getSetting<Schedule>("schedule.lastEnqueued", {});
  const now = Date.now();
  const due = (iso: string | undefined, hours: number) => !iso || now - new Date(iso).getTime() > hours * 3600_000;
  const next: Schedule = { ...last };
  if (due(last.cleanup, 0.05)) {
    await enqueueJob("cleanup_sessions", {});
    next.cleanup = new Date().toISOString();
  }
  if (enabled) {
    const discoverHours = await getSetting<number>("schedule.discoverEveryHours", env.syncDiscoverEveryHours);
    const refreshHours = await getSetting<number>("schedule.refreshEveryHours", env.syncRefreshEveryHours);
    if (due(last.discover, discoverHours)) {
      await enqueueJob("discover", {});
      next.discover = new Date().toISOString();
      console.log("[worker] scheduled discovery");
    }
    if (due(last.refresh, refreshHours)) {
      await enqueueJob("refresh_all", {});
      next.refresh = new Date().toISOString();
      console.log("[worker] scheduled refresh");
    }
  }
  await setSetting("schedule.lastEnqueued", next);
  await setSetting("worker.heartbeat", { at: new Date().toISOString(), workerId });
}

async function loop() {
  await requeueStaleJobs();
  let lastSchedule = 0;
  console.log(`[worker] ${workerId} started`);
  while (!stopping) {
    try {
      if (Date.now() - lastSchedule > 60_000) {
        await schedule();
        lastSchedule = Date.now();
      }
      const job = await claimNextJob(workerId);
      if (!job) {
        await new Promise((r) => setTimeout(r, 2000));
        continue;
      }
      console.log(`[worker] running ${job.type} ${job.id}`);
      try {
        const result = await runJob(job);
        await completeJob(job.id, result);
        console.log(`[worker] ${job.type} ${job.id} succeeded`);
      } catch (err) {
        const message = (err as Error).message;
        console.error(`[worker] ${job.type} ${job.id} failed: ${message}`);
        if (err instanceof GitHubRateLimitError) {
          await db.update(schema.syncJob).set({ attempts: sql`${schema.syncJob.attempts} - 1` }).where(sql`id = ${job.id}`);
          await failJob(job.id, message, { retryAt: err.resetAt });
        } else {
          await failJob(job.id, message, { final: /not found|no launch configuration|No installed build/i.test(message) });
        }
      }
    } catch (err) {
      console.error("[worker] loop error", err);
      await new Promise((r) => setTimeout(r, 5000));
    }
  }
  await pool.end();
}

for (const sig of ["SIGINT", "SIGTERM"]) {
  process.on(sig, () => {
    console.log(`[worker] ${sig} received, finishing current job…`);
    stopping = true;
  });
}

void loop();
