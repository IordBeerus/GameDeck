/** Before the services start: seed an empty database, import the gn-math games if they are
 *  missing, and free jobs cut off by the last shutdown. */
import "../load-env";
import { spawnSync } from "node:child_process";
import { eq, like } from "drizzle-orm";
import { db, pool, schema } from "../../src/server/db";

function run(script: string) {
  const r = spawnSync(process.execPath, ["--import", "tsx", script], { stdio: "inherit" });
  if (r.status !== 0) process.exit(r.status ?? 1);
}

async function main() {
  // Only one instance runs on this setup, so a "running" job at start-up was interrupted.
  await db.update(schema.syncJob).set({ status: "queued" }).where(eq(schema.syncJob.status, "running"));
  const any = await db.query.game.findFirst();
  // A database seeded before the gn-math list was added has no gn-math games. Add them now;
  // the worker then runs the queued install jobs. Repeated starts skip this.
  const gn = any
    ? await db
        .select({ id: schema.game.id })
        .from(schema.game)
        .innerJoin(schema.repository, eq(schema.repository.id, schema.game.repositoryId))
        .where(like(schema.repository.fullName, "gn-math/html/%"))
        .limit(1)
    : [];
  await pool.end();
  if (!any) run("scripts/seed.ts");
  else if (!gn.length) {
    console.log("[prepare] gn-math games missing from the catalog; importing them");
    run("scripts/import-gnmirror.ts");
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
