import { handle } from "@/server/api";
import { env } from "@/server/env";
import { GitHubClient } from "@/server/modules/github/client";
import { requireAdmin } from "@/server/session";

export const GET = handle(async () => {
  await requireAdmin();
  try {
    const data = await new GitHubClient().rateLimit();
    return { ok: true, tokenConfigured: !!env.githubToken, core: data?.resources.core, search: data?.resources.search };
  } catch (err) {
    return { ok: false, tokenConfigured: !!env.githubToken, error: (err as Error).message };
  }
});
