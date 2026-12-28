/** Re-downloads builds that the database lists as installed but whose files are gone. */
import { existsSync } from "node:fs";
import { inArray } from "drizzle-orm";
import { db, schema } from "../../src/server/db";
import { installBuild } from "../../src/server/modules/launch/install";

export async function restoreBuilds() {
  const games = await db.query.game.findMany();
  const current = games.map((g) => g.currentVersionId).filter((id): id is string => !!id);
  const versions = current.length ? await db.select().from(schema.gameVersion).where(inArray(schema.gameVersion.id, current)) : [];
  // "installing" means a restore was cut off part-way.
  const missing = versions.filter((v) => (v.buildStatus === "installed" || v.buildStatus === "installing") && v.installedAt && (!v.buildDir || !existsSync(v.buildDir) || v.buildStatus === "installing"));
  if (missing.length) console.log(`[restore] downloading ${missing.length} game(s) again`);
  for (const v of missing) {
    try {
      await installBuild(v.gameId, v.id);
    } catch (err) {
      console.error(`[restore] ${games.find((g) => g.id === v.gameId)?.title}: ${(err as Error).message}`);
    }
  }
  if (missing.length) console.log("[restore] done");
}
