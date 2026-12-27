/**
 * Seeds the catalog with the approved open-source games in seed/approved-games.json, using
 * the recorded metadata in seed/catalog-snapshot.json (no network needed). Install jobs are
 * queued for every playable game; run `npm run games:install` (or the worker) to download builds.
 * No users, reviews or activity are created: GameDeck only shows genuine user activity.
 */
import "./load-env";
import fs from "node:fs";
import path from "node:path";
import { eq } from "drizzle-orm";
import { db, pool, schema } from "../src/server/db";
import { ingestSnapshot, type Curation } from "../src/server/modules/catalog/ingest";
import type { RepoSnapshot } from "../src/server/modules/github/snapshot";
import { setSetting } from "../src/server/modules/catalog/discovery";

async function main() {
  const root = process.cwd();
  const curated = JSON.parse(fs.readFileSync(path.join(root, "seed/approved-games.json"), "utf8")).games as Curation[];
  const snapshot = JSON.parse(fs.readFileSync(path.join(root, "seed/catalog-snapshot.json"), "utf8")) as { repos: RepoSnapshot[] };
  const byName = new Map(snapshot.repos.map((r) => [r.fullName, r]));

  for (const c of curated) {
    const snap = byName.get(c.repo);
    if (!snap) {
      console.warn(`! ${c.repo}: missing from catalog-snapshot.json (run scripts/build-seed-snapshot.ts)`);
      continue;
    }
    const r = await ingestSnapshot(snap, { curation: c });
    console.log(`✓ ${c.repo} → /game/${r.slug} [${r.classification.adapter}] ${r.newBuild ? "(install queued)" : ""}`);
  }

  await setSetting("schedule.enabled", process.env.SYNC_SCHEDULE_ENABLED !== "false");

  const adminEmail = process.env.ADMIN_EMAIL;
  if (adminEmail) {
    const u = await db.query.user.findFirst({ where: eq(schema.user.email, adminEmail.toLowerCase()) });
    if (u) {
      await db.update(schema.user).set({ role: "admin" }).where(eq(schema.user.id, u.id));
      console.log(`✓ ${adminEmail} is an administrator`);
    } else {
      console.log(`ℹ ADMIN_EMAIL ${adminEmail} has no account yet; it will be promoted automatically when it registers.`);
    }
  }
  await pool.end();
}

main().catch(async (err) => {
  console.error(err);
  await pool.end();
  process.exit(1);
});
