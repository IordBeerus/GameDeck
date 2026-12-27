import { eq } from "drizzle-orm";
import { db, schema } from "@/server/db";
import { env } from "@/server/env";

export class GitHubRateLimitError extends Error {
  constructor(public resetAt: Date, public kind: "core" | "search" | "secondary") {
    super(`GitHub ${kind} rate limit reached; resets at ${resetAt.toISOString()}`);
  }
}

export class GitHubHttpError extends Error {
  constructor(public status: number, public url: string, message: string) {
    super(`GitHub ${status} for ${url}: ${message}`);
  }
}

export type RateState = { limit: number; remaining: number; resetAt: Date; resource: string };

type FetchOptions = { accept?: string; useCache?: boolean; allow404?: boolean };

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Minimal GitHub REST client.
 * - Sends the token when configured (5,000 req/h instead of 60).
 * - Uses conditional requests (ETag / If-None-Match). A 304 does not count against the
 *   primary rate limit, which makes scheduled incremental re-syncs cheap.
 * - Tracks X-RateLimit-* headers, waits briefly when close to the limit and throws a
 *   GitHubRateLimitError (the job queue reschedules the job after the reset) otherwise.
 * - Retries 5xx and secondary rate limits honouring Retry-After.
 */
export class GitHubClient {
  rate: Record<string, RateState> = {};
  requests = 0;
  cacheHits = 0;

  constructor(
    private token: string | null = env.githubToken,
    private apiUrl = env.githubApiUrl,
    private fetchImpl: typeof fetch = fetch,
  ) {}

  private headers(accept = "application/vnd.github+json") {
    const h: Record<string, string> = {
      Accept: accept,
      "User-Agent": "GameDeck-Catalog-Sync (+https://github.com)",
      "X-GitHub-Api-Version": "2022-11-28",
    };
    if (this.token) h.Authorization = `Bearer ${this.token}`;
    return h;
  }

  private trackRate(res: Response) {
    const limit = Number(res.headers.get("x-ratelimit-limit"));
    const remaining = Number(res.headers.get("x-ratelimit-remaining"));
    const reset = Number(res.headers.get("x-ratelimit-reset"));
    const resource = res.headers.get("x-ratelimit-resource") ?? "core";
    if (Number.isFinite(limit) && Number.isFinite(remaining) && Number.isFinite(reset)) {
      this.rate[resource] = { limit, remaining, resetAt: new Date(reset * 1000), resource };
    }
  }

  private async beforeRequest(resource: "core" | "search") {
    const state = this.rate[resource];
    if (!state || state.remaining > 1) return;
    const waitMs = state.resetAt.getTime() - Date.now() + 1000;
    if (waitMs <= 0) return;
    if (waitMs < 65_000) {
      await sleep(waitMs); // search limit resets every minute — just wait
      return;
    }
    throw new GitHubRateLimitError(state.resetAt, resource);
  }

  async request<T = unknown>(path: string, opts: FetchOptions = {}): Promise<{ status: number; data: T | null; fromCache: boolean; headers: Headers }> {
    const url = path.startsWith("http") ? path : `${this.apiUrl}${path}`;
    const resource = path.startsWith("/search/") ? "search" : "core";
    const useCache = opts.useCache !== false;
    const cached = useCache ? await db.query.githubCache.findFirst({ where: eq(schema.githubCache.url, url) }) : undefined;

    for (let attempt = 0; attempt < 4; attempt++) {
      await this.beforeRequest(resource);
      const headers = this.headers(opts.accept);
      if (cached?.etag) headers["If-None-Match"] = cached.etag;
      if (cached?.lastModified) headers["If-Modified-Since"] = cached.lastModified;
      this.requests++;
      const res = await this.fetchImpl(url, { headers, cache: "no-store" });
      this.trackRate(res);

      if (res.status === 304 && cached) {
        this.cacheHits++;
        return { status: 200, data: cached.body as T, fromCache: true, headers: res.headers };
      }
      if (res.status === 404 && opts.allow404) return { status: 404, data: null, fromCache: false, headers: res.headers };

      if (res.status === 403 || res.status === 429) {
        const retryAfter = Number(res.headers.get("retry-after"));
        const remaining = res.headers.get("x-ratelimit-remaining");
        if (Number.isFinite(retryAfter) && retryAfter > 0) {
          if (retryAfter > 120) throw new GitHubRateLimitError(new Date(Date.now() + retryAfter * 1000), "secondary");
          await sleep(retryAfter * 1000);
          continue;
        }
        if (remaining === "0") {
          const reset = Number(res.headers.get("x-ratelimit-reset")) * 1000;
          throw new GitHubRateLimitError(new Date(reset || Date.now() + 3600_000), resource);
        }
      }
      if (res.status >= 500) {
        await sleep(1000 * 2 ** attempt);
        continue;
      }
      if (!res.ok) {
        const body = await res.text().catch(() => "");
        throw new GitHubHttpError(res.status, url, body.slice(0, 300));
      }

      const isJson = (res.headers.get("content-type") ?? "").includes("json") && !opts.accept?.includes("raw");
      const data = (isJson ? await res.json() : await res.text()) as T;
      const etag = res.headers.get("etag");
      const lastModified = res.headers.get("last-modified");
      if (useCache && (etag || lastModified)) {
        await db
          .insert(schema.githubCache)
          .values({ url, etag, lastModified, body: data as object, status: res.status, fetchedAt: new Date() })
          .onConflictDoUpdate({ target: schema.githubCache.url, set: { etag, lastModified, body: data as object, status: res.status, fetchedAt: new Date() } });
      }
      return { status: res.status, data, fromCache: false, headers: res.headers };
    }
    throw new GitHubHttpError(503, url, "GitHub kept failing after retries");
  }

  /* ── typed helpers ─────────────────────────────────── */

  searchRepositories(q: string, page = 1, perPage = 30) {
    const params = new URLSearchParams({ q, sort: "updated", order: "desc", per_page: String(perPage), page: String(page) });
    return this.request<GhSearchResult>(`/search/repositories?${params}`, { useCache: false });
  }
  getRepo(fullName: string) {
    return this.request<GhRepo>(`/repos/${fullName}`, { allow404: true });
  }
  getReadme(fullName: string) {
    return this.request<{ path: string; content: string; encoding: string }>(`/repos/${fullName}/readme`, { allow404: true });
  }
  getLicense(fullName: string) {
    return this.request<{ path: string; content: string; encoding: string; license: { spdx_id: string | null; name: string } | null }>(`/repos/${fullName}/license`, { allow404: true });
  }
  getReleases(fullName: string) {
    return this.request<GhRelease[]>(`/repos/${fullName}/releases?per_page=20`, { allow404: true });
  }
  getTags(fullName: string) {
    return this.request<{ name: string; commit: { sha: string } }[]>(`/repos/${fullName}/tags?per_page=20`, { allow404: true });
  }
  getContributors(fullName: string) {
    return this.request<{ login: string; contributions: number; avatar_url: string; html_url: string; type: string }[]>(`/repos/${fullName}/contributors?per_page=10`, { allow404: true });
  }
  getTree(fullName: string, ref: string) {
    return this.request<{ sha: string; truncated: boolean; tree: { path: string; type: string; size?: number }[] }>(`/repos/${fullName}/git/trees/${encodeURIComponent(ref)}?recursive=1`, { allow404: true });
  }
  getBranch(fullName: string, branch: string) {
    return this.request<{ name: string; commit: { sha: string; commit: { committer: { date: string } } } }>(`/repos/${fullName}/branches/${encodeURIComponent(branch)}`, { allow404: true });
  }
  async rateLimit() {
    const r = await this.request<{ resources: Record<string, { limit: number; remaining: number; reset: number }> }>(`/rate_limit`, { useCache: false });
    return r.data;
  }
}

export function decodeBase64(content: string) {
  return Buffer.from(content, "base64").toString("utf8");
}

export type GhRepo = {
  id: number;
  full_name: string;
  name: string;
  owner: { login: string; type: string; html_url: string };
  description: string | null;
  html_url: string;
  homepage: string | null;
  language: string | null;
  topics?: string[];
  license: { spdx_id: string | null; name: string } | null;
  stargazers_count: number;
  forks_count: number;
  subscribers_count?: number;
  watchers_count: number;
  open_issues_count: number;
  default_branch: string;
  has_pages: boolean;
  archived: boolean;
  disabled?: boolean;
  fork: boolean;
  created_at: string;
  pushed_at: string;
  size: number;
};

export type GhRelease = {
  tag_name: string;
  name: string | null;
  published_at: string | null;
  body: string | null;
  html_url: string;
  draft: boolean;
  prerelease: boolean;
  assets: { name: string; size: number; browser_download_url: string }[];
};

export type GhSearchResult = { total_count: number; incomplete_results: boolean; items: GhRepo[] };
