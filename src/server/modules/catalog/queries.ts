import { and, asc, desc, eq, gt, ilike, inArray, isNotNull, ne, notInArray, or, sql, type SQL } from "drizzle-orm";
import { db, schema } from "@/server/db";
import { cached } from "./cache";

export type Art = { capsule: string | null; screenshots: { url: string; attribution: string; origin: string }[]; banner: string | null; logo: string | null };

export type GameCardData = {
  id: string;
  slug: string;
  title: string;
  developer: string;
  shortDescription: string;
  kind: "html5" | "retro";
  platform: string;
  adapter: string;
  playable: boolean;
  launchStatus: string;
  tags: { name: string; slug: string }[];
  genres: { name: string; slug: string }[];
  reviewCount: number;
  positiveReviewCount: number;
  stars: number | null;
  licenseSpdx: string | null;
  publishedAt: string | null;
  lastUpdatedAt: string | null;
  totalPlaySeconds: number;
  art: Art;
};

export const PUBLIC = eq(schema.game.status, "approved");
export const PLAYABLE_SQL = sql<boolean>`(${schema.game.adapter} <> 'none' AND ${schema.game.currentVersionId} IS NOT NULL AND ${schema.game.launchStatus} <> 'failed')`;

export function isPlayable(g: { adapter: string; currentVersionId: string | null; launchStatus: string }) {
  return g.adapter !== "none" && !!g.currentVersionId && g.launchStatus !== "failed";
}

/** Load tags, genres, artwork and repository stats for a list of games, preserving order. */
export async function hydrateCards(rows: (typeof schema.game.$inferSelect)[]): Promise<GameCardData[]> {
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id);
  const [tags, genres, assets, repos] = await Promise.all([
    db
      .select({ gameId: schema.gameTag.gameId, name: schema.tag.name, slug: schema.tag.slug, weight: schema.gameTag.weight })
      .from(schema.gameTag)
      .innerJoin(schema.tag, eq(schema.tag.id, schema.gameTag.tagId))
      .where(inArray(schema.gameTag.gameId, ids))
      .orderBy(desc(schema.gameTag.weight)),
    db
      .select({ gameId: schema.gameGenre.gameId, name: schema.genre.name, slug: schema.genre.slug })
      .from(schema.gameGenre)
      .innerJoin(schema.genre, eq(schema.genre.id, schema.gameGenre.genreId))
      .where(inArray(schema.gameGenre.gameId, ids)),
    db
      .select()
      .from(schema.gameAsset)
      .where(and(inArray(schema.gameAsset.gameId, ids), eq(schema.gameAsset.hidden, false)))
      .orderBy(asc(schema.gameAsset.position)),
    db
      .select({ id: schema.repository.id, stars: schema.repository.stars, licenseSpdx: schema.repository.licenseSpdx })
      .from(schema.repository)
      .where(inArray(schema.repository.id, rows.map((r) => r.repositoryId))),
  ]);
  const repoMap = new Map(repos.map((r) => [r.id, r]));
  const HIDE_TAGS = new Set(["free-to-play", "open-source"]);
  return rows.map((g) => {
    const a = assets.filter((x) => x.gameId === g.id);
    // Prefer captures (real gameplay) for capsules; README images may be logos or diagrams.
    const shots = [...a.filter((x) => x.kind === "screenshot" && x.origin === "capture"), ...a.filter((x) => x.kind === "screenshot" && x.origin !== "capture")];
    const banner = a.find((x) => x.kind === "banner")?.url ?? null;
    return {
      id: g.id,
      slug: g.slug,
      title: g.title,
      developer: g.developer,
      shortDescription: g.shortDescription,
      kind: g.kind,
      platform: g.platform,
      adapter: g.adapter,
      playable: isPlayable(g),
      launchStatus: g.launchStatus,
      tags: tags.filter((t) => t.gameId === g.id && !HIDE_TAGS.has(t.slug)).slice(0, 6).map(({ name, slug }) => ({ name, slug })),
      genres: genres.filter((t) => t.gameId === g.id).map(({ name, slug }) => ({ name, slug })),
      reviewCount: g.reviewCount,
      positiveReviewCount: g.positiveReviewCount,
      stars: repoMap.get(g.repositoryId)?.stars ?? null,
      licenseSpdx: repoMap.get(g.repositoryId)?.licenseSpdx ?? null,
      publishedAt: g.publishedAt?.toISOString() ?? null,
      lastUpdatedAt: g.lastUpdatedAt?.toISOString() ?? null,
      totalPlaySeconds: g.totalPlaySeconds,
      art: {
        capsule: banner ?? shots[0]?.url ?? null,
        screenshots: shots.slice(0, 8).map((s) => ({ url: s.url, attribution: s.attribution, origin: s.origin })),
        banner,
        logo: a.find((x) => x.kind === "logo")?.url ?? null,
      },
    };
  });
}

export type BrowseSort = "relevance" | "newest" | "updated" | "stars" | "rating" | "played" | "title";
export type BrowseFilters = {
  q?: string;
  genre?: string;
  tag?: string;
  platform?: string; // web | nes | gb | gbc | retro | html5
  playable?: boolean;
  license?: string;
  sort?: BrowseSort;
  page?: number;
  pageSize?: number;
  excludeIds?: string[];
};

function filterWhere(f: BrowseFilters): SQL[] {
  const where: SQL[] = [PUBLIC];
  if (f.platform === "retro") where.push(eq(schema.game.kind, "retro"));
  else if (f.platform === "html5" || f.platform === "web") where.push(eq(schema.game.kind, "html5"));
  else if (f.platform === "gb") where.push(inArray(schema.game.platform, ["gb", "gbc"]));
  else if (f.platform) where.push(eq(schema.game.platform, f.platform));
  if (f.playable) where.push(PLAYABLE_SQL);
  if (f.genre)
    where.push(
      sql`EXISTS (SELECT 1 FROM ${schema.gameGenre} gg JOIN ${schema.genre} ge ON ge.id = gg.genre_id WHERE gg.game_id = ${schema.game.id} AND ge.slug = ${f.genre})`,
    );
  if (f.tag)
    where.push(sql`EXISTS (SELECT 1 FROM ${schema.gameTag} gt JOIN ${schema.tag} t ON t.id = gt.tag_id WHERE gt.game_id = ${schema.game.id} AND t.slug = ${f.tag})`);
  if (f.license) where.push(sql`EXISTS (SELECT 1 FROM ${schema.repository} r WHERE r.id = ${schema.game.repositoryId} AND r.license_spdx = ${f.license})`);
  if (f.excludeIds?.length) where.push(notInArray(schema.game.id, f.excludeIds));
  if (f.q?.trim()) {
    const q = f.q.trim().slice(0, 100);
    where.push(
      or(
        sql`${schema.game.search} @@ websearch_to_tsquery('english', ${q})`,
        ilike(schema.game.title, `%${q.replace(/[%_]/g, "")}%`),
        ilike(schema.game.developer, `%${q.replace(/[%_]/g, "")}%`),
        sql`similarity(${schema.game.title}, ${q}) > 0.3`,
        sql`EXISTS (SELECT 1 FROM ${schema.repository} r WHERE r.id = ${schema.game.repositoryId} AND (r.full_name ILIKE ${`%${q}%`} OR ${q} = ANY(r.topics)))`,
        sql`EXISTS (SELECT 1 FROM ${schema.gameTag} gt JOIN ${schema.tag} t ON t.id = gt.tag_id WHERE gt.game_id = ${schema.game.id} AND t.name ILIKE ${q})`,
      )!,
    );
  }
  return where;
}

function orderFor(f: BrowseFilters): SQL[] {
  const starsSql = sql`(SELECT r.stars FROM ${schema.repository} r WHERE r.id = ${schema.game.repositoryId})`;
  switch (f.sort) {
    case "newest":
      return [sql`${schema.game.publishedAt} DESC NULLS LAST`];
    case "updated":
      return [sql`${schema.game.lastUpdatedAt} DESC NULLS LAST`];
    case "stars":
      return [sql`${starsSql} DESC NULLS LAST`];
    case "rating":
      return [sql`(${schema.game.positiveReviewCount}::float / NULLIF(${schema.game.reviewCount}, 0)) DESC NULLS LAST`, desc(schema.game.reviewCount)];
    case "played":
      return [desc(schema.game.totalPlaySeconds)];
    case "title":
      return [asc(schema.game.title)];
    default:
      if (f.q?.trim())
        return [
          sql`ts_rank(${schema.game.search}, websearch_to_tsquery('english', ${f.q.trim()})) + similarity(${schema.game.title}, ${f.q.trim()}) DESC`,
          sql`${starsSql} DESC NULLS LAST`,
        ];
      return [sql`${schema.game.featuredRank} ASC NULLS LAST`, sql`${starsSql} DESC NULLS LAST`];
  }
}

export async function listGames(f: BrowseFilters = {}) {
  const page = Math.max(1, f.page ?? 1);
  const pageSize = Math.min(60, Math.max(1, f.pageSize ?? 24));
  const where = and(...filterWhere(f));
  const [rows, [{ count }]] = await Promise.all([
    db
      .select()
      .from(schema.game)
      .where(where)
      .orderBy(...orderFor(f), asc(schema.game.title))
      .limit(pageSize)
      .offset((page - 1) * pageSize),
    db.select({ count: sql<number>`count(*)::int` }).from(schema.game).where(where),
  ]);
  return { items: await hydrateCards(rows), total: count, page, pageSize, pages: Math.max(1, Math.ceil(count / pageSize)) };
}

async function cardsWhere(where: SQL | undefined, order: SQL[], limit: number) {
  const rows = await db.select().from(schema.game).where(where).orderBy(...order).limit(limit);
  return hydrateCards(rows);
}

export async function getFacets() {
  return cached("facets", async () => {
    const [genres, tags, platforms, licenses] = await Promise.all([
      db
        .select({ name: schema.genre.name, slug: schema.genre.slug, count: sql<number>`count(*)::int` })
        .from(schema.genre)
        .innerJoin(schema.gameGenre, eq(schema.gameGenre.genreId, schema.genre.id))
        .innerJoin(schema.game, and(eq(schema.game.id, schema.gameGenre.gameId), PUBLIC))
        .groupBy(schema.genre.id)
        .orderBy(desc(sql`count(*)`), asc(schema.genre.name)),
      db
        .select({ name: schema.tag.name, slug: schema.tag.slug, count: sql<number>`count(*)::int` })
        .from(schema.tag)
        .innerJoin(schema.gameTag, eq(schema.gameTag.tagId, schema.tag.id))
        .innerJoin(schema.game, and(eq(schema.game.id, schema.gameTag.gameId), PUBLIC))
        .where(notInArray(schema.tag.slug, ["free-to-play", "open-source"]))
        .groupBy(schema.tag.id)
        .orderBy(desc(sql`count(*)`), asc(schema.tag.name)),
      db.select({ platform: schema.game.platform, count: sql<number>`count(*)::int` }).from(schema.game).where(PUBLIC).groupBy(schema.game.platform),
      db
        .select({ license: schema.repository.licenseSpdx, count: sql<number>`count(*)::int` })
        .from(schema.game)
        .innerJoin(schema.repository, eq(schema.repository.id, schema.game.repositoryId))
        .where(PUBLIC)
        .groupBy(schema.repository.licenseSpdx)
        .orderBy(desc(sql`count(*)`)),
    ]);
    return { genres, tags, platforms, licenses: licenses.filter((l) => l.license) as { license: string; count: number }[] };
  });
}

export async function getStoreShelves() {
  return cached("shelves", async () => {
    const trendingIds = await db
      .select({ gameId: schema.playSession.gameId, n: sql<number>`count(*)::int` })
      .from(schema.playSession)
      .innerJoin(schema.game, and(eq(schema.game.id, schema.playSession.gameId), PUBLIC))
      .where(gt(schema.playSession.startedAt, sql`now() - interval '7 days'`))
      .groupBy(schema.playSession.gameId)
      .orderBy(desc(sql`count(*)`))
      .limit(12);

    const [featured, recentlyAdded, mostPlayed, topRated, retro, html5, popularOnGithub, recentlyUpdated] = await Promise.all([
      cardsWhere(and(PUBLIC, isNotNull(schema.game.featuredRank)), [asc(schema.game.featuredRank)], 8),
      cardsWhere(PUBLIC, [sql`${schema.game.publishedAt} DESC NULLS LAST`, desc(schema.game.createdAt)], 12),
      cardsWhere(and(PUBLIC, gt(schema.game.totalPlaySeconds, 0)), [desc(schema.game.totalPlaySeconds)], 12),
      cardsWhere(and(PUBLIC, gt(schema.game.reviewCount, 0)), orderFor({ sort: "rating" }), 12),
      cardsWhere(and(PUBLIC, eq(schema.game.kind, "retro")), [sql`${PLAYABLE_SQL} DESC`, asc(schema.game.featuredRank), asc(schema.game.title)], 12),
      cardsWhere(and(PUBLIC, eq(schema.game.kind, "html5")), orderFor({ sort: "stars" }), 12),
      cardsWhere(PUBLIC, orderFor({ sort: "stars" }), 12),
      cardsWhere(PUBLIC, [sql`${schema.game.lastUpdatedAt} DESC NULLS LAST`], 12),
    ]);
    const trendingRows = trendingIds.length ? await db.select().from(schema.game).where(inArray(schema.game.id, trendingIds.map((t) => t.gameId))) : [];
    const trending = (await hydrateCards(trendingRows)).sort((a, b) => trendingIds.findIndex((t) => t.gameId === a.id) - trendingIds.findIndex((t) => t.gameId === b.id));
    const facets = await getFacets();
    const genreShelves = await Promise.all(
      facets.genres
        .filter((g) => g.count >= 2)
        .slice(0, 6)
        .map(async (g) => ({ genre: g, games: (await listGames({ genre: g.slug, pageSize: 10, sort: "stars" })).items })),
    );
    const total = facets.platforms.reduce((s, p) => s + p.count, 0);
    return {
      featured: featured.length ? featured : popularOnGithub.slice(0, 6),
      trending,
      recentlyAdded,
      mostPlayed,
      topRated,
      retro,
      html5,
      popularOnGithub,
      recentlyUpdated,
      genreShelves,
      tags: facets.tags.slice(0, 24),
      total,
    };
  });
}

export async function getGameBySlug(slug: string, opts: { includeUnpublished?: boolean } = {}) {
  const g = await db.query.game.findFirst({
    where: and(eq(schema.game.slug, slug), opts.includeUnpublished ? undefined : PUBLIC),
    with: { repository: true },
  });
  if (!g) return null;
  const [card] = await hydrateCards([g]);
  const [versions, allAssets] = await Promise.all([
    db.select().from(schema.gameVersion).where(eq(schema.gameVersion.gameId, g.id)).orderBy(desc(schema.gameVersion.createdAt)).limit(20),
    db.select().from(schema.gameAsset).where(and(eq(schema.gameAsset.gameId, g.id), eq(schema.gameAsset.hidden, false))).orderBy(asc(schema.gameAsset.position)),
  ]);
  const currentVersion = versions.find((v) => v.id === g.currentVersionId) ?? null;
  return { game: g, repo: g.repository, card, versions, currentVersion, assets: allAssets };
}

export async function relatedGames(gameId: string, limit = 8) {
  const rows = await db.execute<{ id: string; score: number }>(sql`
    WITH mine AS (
      SELECT tag_id AS k, 'tag' AS t FROM game_tag WHERE game_id = ${gameId}
      UNION ALL SELECT genre_id, 'genre' FROM game_genre WHERE game_id = ${gameId}
    )
    SELECT g.id, (
      (SELECT count(*) FROM game_tag gt JOIN mine m ON m.k = gt.tag_id AND m.t = 'tag' WHERE gt.game_id = g.id) +
      2 * (SELECT count(*) FROM game_genre gg JOIN mine m ON m.k = gg.genre_id AND m.t = 'genre' WHERE gg.game_id = g.id) +
      CASE WHEN g.kind = (SELECT kind FROM game WHERE id = ${gameId}) THEN 1 ELSE 0 END
    )::float AS score
    FROM game g
    WHERE g.status = 'approved' AND g.id <> ${gameId}
    ORDER BY score DESC, g.total_play_seconds DESC
    LIMIT ${limit}`);
  const ids = rows.rows.map((r) => r.id);
  if (!ids.length) return [];
  const games = await db.select().from(schema.game).where(inArray(schema.game.id, ids));
  return (await hydrateCards(games)).sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
}

export async function suggest(q: string) {
  const term = q.trim().slice(0, 60);
  if (term.length < 1) return { games: [], developers: [], tags: [], genres: [] };
  const like = `%${term.replace(/[%_]/g, "")}%`;
  const [games, developers, tags, genres] = await Promise.all([
    db
      .select({ id: schema.game.id, slug: schema.game.slug, title: schema.game.title, developer: schema.game.developer, platform: schema.game.platform })
      .from(schema.game)
      .where(and(PUBLIC, or(ilike(schema.game.title, like), sql`similarity(${schema.game.title}, ${term}) > 0.25`, sql`${schema.game.search} @@ websearch_to_tsquery('english', ${term})`)))
      .orderBy(sql`similarity(${schema.game.title}, ${term}) DESC`)
      .limit(6),
    db
      .selectDistinct({ developer: schema.game.developer })
      .from(schema.game)
      .where(and(PUBLIC, ilike(schema.game.developer, like)))
      .limit(4),
    db.select({ name: schema.tag.name, slug: schema.tag.slug }).from(schema.tag).where(ilike(schema.tag.name, like)).limit(4),
    db.select({ name: schema.genre.name, slug: schema.genre.slug }).from(schema.genre).where(ilike(schema.genre.name, like)).limit(3),
  ]);
  const ids = games.map((g) => g.id);
  const art = ids.length ? await hydrateCards(await db.select().from(schema.game).where(inArray(schema.game.id, ids))) : [];
  return {
    games: games.map((g) => ({ ...g, capsule: art.find((a) => a.id === g.id)?.art.capsule ?? null })),
    developers: developers.map((d) => d.developer),
    tags,
    genres,
  };
}

export async function gamesByIds(ids: string[]) {
  if (!ids.length) return [];
  const rows = await db.select().from(schema.game).where(and(inArray(schema.game.id, ids), PUBLIC));
  return (await hydrateCards(rows)).sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
}

export async function gamesBySlugs(slugs: string[]) {
  if (!slugs.length) return [];
  const rows = await db.select().from(schema.game).where(and(inArray(schema.game.slug, slugs), PUBLIC));
  return (await hydrateCards(rows)).sort((a, b) => slugs.indexOf(a.slug) - slugs.indexOf(b.slug));
}

export { ne };
