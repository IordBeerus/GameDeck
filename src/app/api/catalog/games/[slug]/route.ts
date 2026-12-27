import { handle } from "@/server/api";
import { getGameBySlug } from "@/server/modules/catalog/queries";
import { HttpError } from "@/server/session";

export const GET = handle(async (_req: Request, ctx: { params: Promise<{ slug: string }> }) => {
  const { slug } = await ctx.params;
  const d = await getGameBySlug(slug);
  if (!d) throw new HttpError(404, "Game not found");
  const { repo, game, ...rest } = d;
  return {
    ...rest,
    game: { ...game, repository: undefined },
    repository: { fullName: repo.fullName, htmlUrl: repo.htmlUrl, stars: repo.stars, forks: repo.forks, license: repo.licenseSpdx, language: repo.language, topics: repo.topics, pushedAt: repo.pushedAt },
  };
});
