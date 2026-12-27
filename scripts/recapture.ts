/** Replaces the automatic screenshots of the given games. Usage: npx tsx scripts/recapture.ts <slug> [<slug>...] then npm run games:install */
import "./load-env";
import { and, eq } from "drizzle-orm";
import { db, pool, schema } from "../src/server/db";
import { enqueueJob } from "../src/server/jobs/queue";

async function main() {
  const slugs = process.argv.slice(2);
  if (!slugs.length) throw new Error("Give at least one game slug.");
  for (const slug of slugs) {
    const g = await db.query.game.findFirst({ where: eq(schema.game.slug, slug) });
    if (!g) {
      console.log(`${slug}: not found`);
      continue;
    }
    await db.delete(schema.gameAsset).where(and(eq(schema.gameAsset.gameId, g.id), eq(schema.gameAsset.origin, "capture")));
    await enqueueJob("capture_screenshots", { gameId: g.id });
    console.log(`${slug}: queued`);
  }
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
