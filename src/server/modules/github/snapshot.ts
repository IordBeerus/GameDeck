import type { Contributor, ReleaseInfo } from "@/server/db/schema";
import { decodeBase64, type GitHubClient } from "./client";

/**
 * Everything GameDeck knows about one repository at one point in time.
 * Produced either live from the GitHub API (fetchRepoSnapshot) or, for the
 * seed catalog, from a recorded API capture plus the repository's own files.
 */
export type RepoSnapshot = {
  githubId: number | null;
  fullName: string;
  owner: string;
  ownerType: string | null;
  name: string;
  description: string | null;
  htmlUrl: string;
  homepage: string | null;
  language: string | null;
  topics: string[];
  licenseSpdx: string | null;
  licenseName: string | null;
  licenseText: string | null;
  stars: number | null;
  forks: number | null;
  watchers: number | null;
  openIssues: number | null;
  defaultBranch: string;
  hasPages: boolean | null;
  archived: boolean;
  createdAt: string | null;
  pushedAt: string | null;
  readme: { path: string; text: string } | null;
  contributors: Contributor[];
  releases: ReleaseInfo[];
  tags: { name: string; date: string | null }[];
  trees: Record<string, { path: string; size?: number }[]>;
  /** head commit per inspected ref: sha + committer date */
  heads: Record<string, { sha: string; date: string | null }>;
  discoveredVia: string;
  capturedAt: string;
};

export async function fetchRepoSnapshot(client: GitHubClient, fullName: string, discoveredVia = "manual"): Promise<RepoSnapshot | null> {
  const repoRes = await client.getRepo(fullName);
  const repo = repoRes.data;
  if (!repo || repoRes.status === 404) return null;

  const [readmeRes, licenseRes, releasesRes, contributorsRes, tagsRes] = await Promise.all([
    client.getReadme(repo.full_name),
    client.getLicense(repo.full_name),
    client.getReleases(repo.full_name),
    client.getContributors(repo.full_name),
    client.getTags(repo.full_name),
  ]);

  const trees: RepoSnapshot["trees"] = {};
  const heads: RepoSnapshot["heads"] = {};
  const refs = [repo.default_branch];
  if (repo.has_pages && repo.default_branch !== "gh-pages") refs.push("gh-pages");
  for (const ref of refs) {
    const branch = await client.getBranch(repo.full_name, ref);
    if (!branch.data) continue;
    heads[ref] = { sha: branch.data.commit.sha, date: branch.data.commit.commit?.committer?.date ?? null };
    const tree = await client.getTree(repo.full_name, branch.data.commit.sha);
    if (tree.data) {
      trees[ref] = tree.data.tree.filter((e) => e.type === "blob").map((e) => ({ path: e.path, size: e.size }));
    }
  }

  return {
    githubId: repo.id,
    fullName: repo.full_name,
    owner: repo.owner.login,
    ownerType: repo.owner.type,
    name: repo.name,
    description: repo.description,
    htmlUrl: repo.html_url,
    homepage: repo.homepage || null,
    language: repo.language,
    topics: repo.topics ?? [],
    licenseSpdx: licenseRes.data?.license?.spdx_id ?? repo.license?.spdx_id ?? null,
    licenseName: licenseRes.data?.license?.name ?? repo.license?.name ?? null,
    licenseText: licenseRes.data?.content ? decodeBase64(licenseRes.data.content).slice(0, 60_000) : null,
    stars: repo.stargazers_count,
    forks: repo.forks_count,
    watchers: repo.subscribers_count ?? repo.watchers_count,
    openIssues: repo.open_issues_count,
    defaultBranch: repo.default_branch,
    hasPages: repo.has_pages,
    archived: repo.archived,
    createdAt: repo.created_at,
    pushedAt: repo.pushed_at,
    readme: readmeRes.data?.content ? { path: readmeRes.data.path, text: decodeBase64(readmeRes.data.content) } : null,
    contributors: (contributorsRes.data ?? [])
      .filter((c) => c.type !== "Bot")
      .slice(0, 10)
      .map((c) => ({ login: c.login, name: null, contributions: c.contributions, avatarUrl: c.avatar_url, profileUrl: c.html_url })),
    releases: (releasesRes.data ?? [])
      .filter((r) => !r.draft)
      .map((r) => ({
        tag: r.tag_name,
        name: r.name,
        publishedAt: r.published_at,
        body: (r.body ?? "").slice(0, 4000),
        url: r.html_url,
        assets: r.assets.map((a) => ({ name: a.name, size: a.size, url: a.browser_download_url })),
      })),
    tags: (tagsRes.data ?? []).map((t) => ({ name: t.name, date: null })),
    trees,
    heads,
    discoveredVia,
    capturedAt: new Date().toISOString(),
  };
}
