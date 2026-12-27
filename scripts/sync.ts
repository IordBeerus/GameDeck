/** Runs a GitHub sync inline. Usage: npm run catalog:sync -- [discover|refresh|repo owner/name] [--limit N] */
import "./load-env";
import { pool } from "../src/server/db";
import { refreshRepository, runDiscovery } from "../src/server/modules/catalog/discovery";
import { handlers } from "../src/server/jobs/handlers";

async function main() {
  const [mode = "discover", arg] = process.argv.slice(2).filter((a) => !a.startsWith("--"));
  const limitIdx = process.argv.indexOf("--limit");
  const limit = limitIdx > 0 ? Number(process.argv[limitIdx + 1]) : undefined;
  const log = (line: string) => console.log(line);
  if (mode === "discover") console.log(await runDiscovery({ limit, log }));
  else if (mode === "refresh") console.log(await handlers.refresh_all({ jobId: "cli", payload: { olderThanHours: 0, limit: limit ?? 500 }, log: async (l) => log(l) }));
  else if (mode === "repo" && arg) console.log(await refreshRepository(arg));
  else console.log("Usage: npm run catalog:sync -- [discover|refresh|repo owner/name] [--limit N]");
  await pool.end();
}

main().catch(async (err) => {
  console.error(err.message ?? err);
  await pool.end();
  process.exit(1);
});
