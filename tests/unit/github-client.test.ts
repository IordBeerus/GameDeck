import { describe, expect, it, vi } from "vitest";
import { GitHubClient, GitHubRateLimitError } from "@/server/modules/github/client";

function res(status: number, body: unknown, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });
}

describe("GitHub client", () => {
  it("sends the token and API version headers and tracks rate limits", async () => {
    const fetchMock = vi.fn().mockResolvedValue(res(200, { total_count: 0, incomplete_results: false, items: [] }, { "x-ratelimit-limit": "30", "x-ratelimit-remaining": "29", "x-ratelimit-reset": "2000000000", "x-ratelimit-resource": "search" }));
    const client = new GitHubClient("tok123", "https://api.github.test", fetchMock as unknown as typeof fetch);
    await client.searchRepositories("topic:html5-game");
    const [, init] = fetchMock.mock.calls[0];
    expect(init.headers.Authorization).toBe("Bearer tok123");
    expect(init.headers["X-GitHub-Api-Version"]).toBe("2022-11-28");
    expect(client.rate.search.remaining).toBe(29);
  });

  it("throws a rate-limit error with the reset time when the primary limit is exhausted", async () => {
    const reset = Math.floor(Date.now() / 1000) + 3600;
    const fetchMock = vi.fn().mockResolvedValue(res(403, { message: "API rate limit exceeded" }, { "x-ratelimit-remaining": "0", "x-ratelimit-reset": String(reset) }));
    const client = new GitHubClient(null, "https://api.github.test", fetchMock as unknown as typeof fetch);
    await expect(client.searchRepositories("x")).rejects.toBeInstanceOf(GitHubRateLimitError);
  });

  it("retries server errors", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(res(502, {}))
      .mockResolvedValueOnce(res(200, { total_count: 1, incomplete_results: false, items: [] }));
    const client = new GitHubClient(null, "https://api.github.test", fetchMock as unknown as typeof fetch);
    const r = await client.searchRepositories("x");
    expect(r.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
