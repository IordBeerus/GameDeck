/**
 * Builds seed/catalog-snapshot.json for the approved seed games.
 *
 * For every repository in seed/approved-games.json it combines:
 *  - fields captured from the GitHub REST API (seed/github-api-capture.json), and
 *  - the repository's own README, LICENSE file, file tree, tags and contributor history,
 *    read from a git clone (git is used instead of the API so this works without a token).
 *
 * Nothing is invented: fields that are unavailable stay null and are shown as unavailable.
 * Usage: npx tsx scripts/build-seed-snapshot.ts [--cache .cache/seed-repos]
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import type { RepoSnapshot } from "../src/server/modules/github/snapshot";

const root = process.cwd();
const cacheDir = path.resolve(root, process.argv.includes("--cache") ? process.argv[process.argv.indexOf("--cache") + 1] : ".cache/seed-repos");
const approved = JSON.parse(fs.readFileSync(path.join(root, "seed/approved-games.json"), "utf8")).games as { repo: string; build: Record<string, string> | null }[];
const capture = JSON.parse(fs.readFileSync(path.join(root, "seed/github-api-capture.json"), "utf8"));

function git(dir: string, args: string[], allowFail = false) {
  try {
    return execFileSync("git", ["-C", dir, ...args], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] });
  } catch (err) {
    if (allowFail) return "";
    throw err;
  }
}

function ensureClone(fullName: string) {
  const dir = path.join(cacheDir, `${fullName.replace("/", "__")}.git`);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(cacheDir, { recursive: true });
    console.log(`  cloning ${fullName} (blobless)…`);
    execFileSync("git", ["clone", "--bare", "--filter=blob:none", `https://github.com/${fullName}.git`, dir], { stdio: "ignore" });
  } else {
    execFileSync("git", ["-C", dir, "fetch", "--quiet", "--tags", "origin", "+refs/heads/*:refs/heads/*"], { stdio: "ignore" });
  }
  return dir;
}

function tree(dir: string, ref: string) {
  return git(dir, ["ls-tree", "-r", "-l", ref], true)
    .split("\n")
    .filter(Boolean)
    .map((line) => {
      const m = line.match(/^\d+ blob [0-9a-f]+\s+(\d+|-)\t(.+)$/);
      return m ? { path: m[2], size: m[1] === "-" ? undefined : Number(m[1]) } : null;
    })
    .filter((x): x is { path: string; size: number | undefined } => !!x);
}

function findFile(files: { path: string }[], patterns: RegExp[]) {
  for (const re of patterns) {
    const hit = files.find((f) => !f.path.includes("/") && re.test(f.path));
    if (hit) return hit.path;
  }
  return null;
}

const out: RepoSnapshot[] = [];
for (const entry of approved) {
  const api = capture.repos[entry.repo];
  if (!api) throw new Error(`No API capture for ${entry.repo}`);
  console.log(`• ${entry.repo}`);
  const dir = ensureClone(entry.repo);
  const branches = git(dir, ["for-each-ref", "--format=%(refname:short)", "refs/heads"]).split("\n").filter(Boolean);
  const defaultBranch: string = api.default_branch;
  const refs = [defaultBranch];
  if (branches.includes("gh-pages") && defaultBranch !== "gh-pages") refs.push("gh-pages");
  const buildRef = entry.build && "ref" in entry.build ? entry.build.ref : null;
  if (buildRef && !refs.includes(buildRef) && branches.includes(buildRef)) refs.push(buildRef);

  const trees: RepoSnapshot["trees"] = {};
  const heads: RepoSnapshot["heads"] = {};
  for (const ref of refs) {
    trees[ref] = tree(dir, ref);
    const [sha, date] = git(dir, ["log", "-1", "--format=%H|%cI", ref]).trim().split("|");
    heads[ref] = { sha, date };
  }

  const files = trees[defaultBranch];
  const readmePath = findFile(files, [/^readme\.md$/i, /^readme\.markdown$/i, /^readme(\.txt)?$/i, /^readme\.\w+$/i]);
  const licensePath = findFile(files, [
    /^licen[cs]e(\.md|\.txt)?$/i,
    /^copying(\.md|\.txt)?$/i,
    /^licen[cs]e\.\w+$/i,
    /^licen[cs]e[_-][\w.-]+$/i,
    /^unlicen[cs]e/i,
    // A license text named after the license, e.g. gpl-3.0.txt
    /^(a?gpl|lgpl|mit|bsd|apache|zlib|mpl)[-_.]?[\d.]*(\.txt|\.md)?$/i,
  ]);
  const readme = readmePath ? git(dir, ["show", `${defaultBranch}:${readmePath}`]) : null;
  const licenseText = licensePath ? git(dir, ["show", `${defaultBranch}:${licensePath}`]).slice(0, 60_000) : null;

  const contributors = git(dir, ["shortlog", "-sn", "--no-merges", defaultBranch], true)
    .split("\n")
    .filter(Boolean)
    .slice(0, 10)
    .map((line) => {
      const m = line.trim().match(/^(\d+)\s+(.+)$/);
      return m ? { login: null, name: m[2].trim(), contributions: Number(m[1]), avatarUrl: null, profileUrl: null } : null;
    })
    .filter((c): c is NonNullable<typeof c> => !!c);

  const tags = git(dir, ["for-each-ref", "--sort=-creatordate", "--format=%(refname:short)|%(creatordate:iso-strict)", "refs/tags"], true)
    .split("\n")
    .filter(Boolean)
    .slice(0, 20)
    .map((l) => {
      const [name, date] = l.split("|");
      return { name, date: date || null };
    });

  out.push({
    githubId: api.id,
    fullName: entry.repo,
    owner: api.owner,
    ownerType: api.owner_type,
    name: entry.repo.split("/")[1],
    description: api.description,
    htmlUrl: `https://github.com/${entry.repo}`,
    homepage: api.homepage || null,
    language: api.language,
    topics: api.topics ?? [],
    licenseSpdx: api.license,
    licenseName: null,
    licenseText,
    stars: api.stars,
    forks: api.forks,
    watchers: api.watchers,
    openIssues: api.open_issues,
    defaultBranch,
    hasPages: api.has_pages,
    archived: api.archived,
    createdAt: api.created_at,
    pushedAt: api.pushed_at,
    readme: readme && readmePath ? { path: readmePath, text: readme } : null,
    contributors,
    releases: (api.releases ?? []).map((r: { tag: string; name: string | null; published_at: string | null; body: string; assets: { name: string; size: number; url: string }[] }) => ({
      tag: r.tag,
      name: r.name,
      publishedAt: r.published_at,
      body: r.body ?? "",
      url: `https://github.com/${entry.repo}/releases/tag/${encodeURIComponent(r.tag)}`,
      assets: r.assets ?? [],
    })),
    tags,
    trees,
    heads,
    discoveredVia: "seed",
    capturedAt: api.captured_at ?? capture.capturedAt,
  });
}

const target = path.join(root, "seed/catalog-snapshot.json");
fs.writeFileSync(target, JSON.stringify({ generatedAt: new Date().toISOString(), repos: out }, null, 1));
console.log(`Wrote ${out.length} repositories to ${path.relative(root, target)} (${(fs.statSync(target).size / 1024).toFixed(0)} KB)`);
