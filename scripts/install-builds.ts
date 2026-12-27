/** Runs queued install/check/capture jobs inline (without the worker). Usage: npm run games:install [-- --no-capture] */
import "./load-env";
import { and, eq, inArray } from "drizzle-orm";
import { db, pool, schema } from "../src/server/db";
import { runJob } from "../src/server/jobs/handlers";
import { completeJob, failJob } from "../src/server/jobs/queue";

async function main() {
  const types = process.argv.includes("--no-capture") ? ["install_build", "check_launch"] : ["install_build", "check_launch", "capture_screenshots"];
  for (let round = 0; round < 3; round++) {
    const jobs = await db.select().from(schema.syncJob).where(and(eq(schema.syncJob.status, "queued"), inArray(schema.syncJob.type, types)));
    if (!jobs.length) break;
    for (const job of jobs) {
      const g = job.payload.gameId ? await db.query.game.findFirst({ where: eq(schema.game.id, String(job.payload.gameId)) }) : null;
      process.stdout.write(`${job.type.padEnd(20)} ${g?.title ?? ""} … `);
      await db.update(schema.syncJob).set({ status: "running", startedAt: new Date(), attempts: job.attempts + 1 }).where(eq(schema.syncJob.id, job.id));
      try {
        const result = await runJob(job);
        await completeJob(job.id, result as Record<string, unknown>);
        console.log("ok", job.type === "check_launch" ? (result as { status: string }).status : "");
      } catch (err) {
        await failJob(job.id, (err as Error).message, { final: true });
        console.log(`FAILED: ${(err as Error).message}`);
      }
    }
  }
  await pool.end();
}

main().catch(async (err) => {
  console.error(err);
  await pool.end();
  process.exit(1);
});
