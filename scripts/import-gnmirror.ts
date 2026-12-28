/**
 * Imports the gn-math game list (seed/gn-math-games.json) into the catalog.
 * `npm run db:seed` runs this too; use this script to import the list on its own.
 * Run `npm run games:install` afterwards to download the builds.
 *
 * Usage: npm run games:import-gnmirror [-- --limit N]
 */
import "./load-env";
import { pool } from "../src/server/db";
import { importGnMirror } from "../src/server/modules/catalog/gnmirror";

async function main() {
  const limitArg = process.argv.indexOf("--limit");
  const limit = limitArg > 0 ? Number(process.argv[limitArg + 1]) : undefined;
  const r = await importGnMirror({ limit });
  console.log(`Imported ${r.total} games (${r.queued} new builds queued). Run "npm run games:install" to download them.`);
  await pool.end();
}

main().catch(async (err) => {
  console.error(err);
  await pool.end();
  process.exit(1);
});
