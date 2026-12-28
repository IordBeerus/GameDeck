/** Before the services start: seed an empty database, and free jobs cut off by the last shutdown. */
import "../load-env";
import { spawnSync } from "node:child_process";
import { eq } from "drizzle-orm";
import { db, pool, schema } from "../../src/server/db";

async function main() {
  // Only one instance runs on this setup, so a "running" job at start-up was interrupted.
  await db.update(schema.syncJob).set({ status: "queued" }).where(eq(schema.syncJob.status, "running"));
  const any = await db.query.game.findFirst();
  await pool.end();
  if (!any) {
    const r = spawnSync(process.execPath, ["--import", "tsx", "scripts/seed.ts"], { stdio: "inherit" });
    process.exit(r.status ?? 1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
