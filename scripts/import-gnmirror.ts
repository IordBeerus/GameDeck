/**
 * Imports the gn-math game list (seed/gn-math-games.json) into the catalog.
 *
 * Each game is one HTML page in https://github.com/gn-math/html and its cover art is in
 * https://github.com/gn-math/covers. No network is needed to import: the script builds a
 * snapshot per game and reuses the normal ingest path (so games are approved, a cover asset
 * is recorded, and an install job is queued). Run `npm run games:install` afterwards.
 *
 * The pages load their scripts and assets from jsDelivr, so hosted play needs
 * GAME_HOST_ALLOW_EXTERNAL=true on the game host.
 *
 * Usage: npm run games:import-gnmirror [-- --limit N]
 */
import "./load-env";
import fs from "node:fs";
import path from "node:path";
import { pool } from "../src/server/db";
import { ingestSnapshot, type Curation } from "../src/server/modules/catalog/ingest";
import type { RepoSnapshot } from "../src/server/modules/github/snapshot";

type GameEntry = { id: number; title: string; author: string; authorLink: string | null; file: string; specials: string[] };
type Catalog = {
  html: { repo: string; sha: string; branch: string; rawBase: string };
  covers: { repo: string; rawBase: string };
  games: GameEntry[];
};

const GENRES: [string, RegExp][] = [
  ["Puzzle", /\b(puzzle|2048|block|tetris|sudoku|sort|match|minesweeper|word|quiz)\b/i],
  ["Racing", /\b(racing|racer|race|drift|moto|kart|car|cars|bike|stunt|traffic|turbo)\b/i],
  ["Shooter", /\b(shoot|shooter|gun|sniper|fps|war|battle|combat|strike|zombie|vs\.?|survival)\b/i],
  ["Platformer", /\b(platform|jump|runner|run|mario|sonic|parkour|climb|ninja|bros)\b/i],
  ["Sports", /\b(soccer|football|basket|tennis|golf|baseball|boxing|pool|bowl|sport|skate|surf)\b/i],
  ["Action", /\b(action|fight|fighting|battle|hero|adventure|quest|attack|war)\b/i],
  ["Simulation", /\b(simulator|sim|tycoon|idle|clicker|builder|farm|city|hospital|life)\b/i],
  ["Horror", /\b(five nights|freddy|fnaf|horror|scary|granny|baldi|creepy|ghost|night|dark)\b/i],
];

function guessGenres(text: string) {
  const hits = GENRES.filter(([, re]) => re.test(text)).map(([g]) => g);
  return hits.length ? hits.slice(0, 3) : ["Arcade"];
}

function snapshotFor(cat: Catalog, g: GameEntry): RepoSnapshot {
  const fullName = `${cat.html.repo}/${g.file}`;
  const htmlUrl = `https://github.com/${cat.html.repo}/blob/${cat.html.branch}/${encodeURIComponent(g.file)}`;
  return {
    githubId: null,
    fullName,
    owner: cat.html.repo.split("/")[0],
    ownerType: "Organization",
    name: cat.html.repo.split("/")[1],
    description: `${g.title} by ${g.author}. Hosted from ${cat.html.repo}.`,
    htmlUrl,
    homepage: g.authorLink,
    language: "HTML",
    topics: [],
    licenseSpdx: null,
    licenseName: null,
    licenseText: null,
    stars: null,
    forks: null,
    watchers: null,
    openIssues: null,
    defaultBranch: cat.html.branch,
    hasPages: false,
    archived: false,
    createdAt: null,
    pushedAt: null,
    readme: null,
    contributors: [],
    releases: [],
    tags: [],
    trees: { [cat.html.branch]: [{ path: g.file, size: undefined }] },
    heads: { [cat.html.branch]: { sha: cat.html.sha, date: null } },
    discoveredVia: "gn-math",
    capturedAt: new Date().toISOString(),
  };
}

async function main() {
  const root = process.cwd();
  const catalog = JSON.parse(fs.readFileSync(path.join(root, "seed/gn-math-games.json"), "utf8")) as Catalog;
  const limitArg = process.argv.indexOf("--limit");
  const games = limitArg > 0 ? catalog.games.slice(0, Number(process.argv[limitArg + 1])) : catalog.games;
  let done = 0;
  for (const g of games) {
    const snap = snapshotFor(catalog, g);
    const sourceUrl = `${catalog.html.rawBase}/${catalog.html.sha}/${encodeURIComponent(g.file)}`;
    const coverUrl = `${catalog.covers.rawBase}/${g.id}.png`;
    const curation: Curation = {
      repo: snap.fullName,
      kind: "html5",
      adapter: "html5-static",
      title: g.title.slice(0, 80),
      developer: g.author,
      build: { ref: catalog.html.branch, path: "", entry: "index.html", sourceUrl },
      coverUrl,
      genres: guessGenres(`${g.title} ${g.specials.join(" ")}`),
      tags: ["HTML5", "Free to Play", ...(g.specials.includes("port") ? ["Port"] : []), ...(g.specials.includes("fnf") ? ["Rhythm"] : [])],
      licenseNote: `Hosted from the gn-math community archive (${catalog.html.repo}); ${g.author} made this game. Cover art from ${catalog.covers.repo}.`,
    };
    const r = await ingestSnapshot(snap, { curation });
    if (r.newBuild) done++;
    console.log(`✓ ${g.title} → /game/${r.slug}`);
  }
  console.log(`Imported ${games.length} games (${done} new builds queued). Run "npm run games:install" to download them.`);
  await pool.end();
}

main().catch(async (err) => {
  console.error(err);
  await pool.end();
  process.exit(1);
});
