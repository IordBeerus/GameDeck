import { and, eq, inArray, notInArray, sql } from "drizzle-orm";
import { db, schema } from "@/server/db";
import { hydrateCards, PUBLIC, type GameCardData } from "@/server/modules/catalog/queries";

export type Recommendation = GameCardData & { reasons: string[] };

/**
 * Content-based recommendations. A user profile is a weighted vector over tags and genres built from:
 *   library (+1), favorites (+2), playtime (+log minutes), wishlist (+1.5),
 *   positive reviews (+3) and negative reviews (−3), and recently viewed games (+0.5).
 * Candidates the user already owns are excluded; score = cosine-like overlap + small popularity prior.
 * New users (empty profile) get a curated mix of featured, most played and best-rated games.
 */
export async function recommend(userId: string | null, limit = 12, opts: { excludeIds?: string[] } = {}): Promise<Recommendation[]> {
  const weights = new Map<string, number>(); // key "t:<id>" or "g:<id>"
  const owned = new Set<string>(opts.excludeIds ?? []);
  const reasonsFor = new Map<string, string>();

  if (userId) {
    const [lib, wish, reviews, views] = await Promise.all([
      db.select().from(schema.libraryEntry).where(eq(schema.libraryEntry.userId, userId)),
      db.select().from(schema.wishlistEntry).where(eq(schema.wishlistEntry.userId, userId)),
      db.select().from(schema.review).where(eq(schema.review.userId, userId)),
      db.select().from(schema.gameView).where(eq(schema.gameView.userId, userId)).limit(30),
    ]);
    const signal = new Map<string, number>();
    for (const e of lib) {
      owned.add(e.gameId);
      signal.set(e.gameId, (signal.get(e.gameId) ?? 0) + 1 + (e.favorite ? 2 : 0) + Math.log1p(e.playtimeSeconds / 60));
    }
    for (const w of wish) {
      owned.add(w.gameId);
      signal.set(w.gameId, (signal.get(w.gameId) ?? 0) + 1.5);
    }
    for (const r of reviews) signal.set(r.gameId, (signal.get(r.gameId) ?? 0) + (r.recommended ? 3 : -3));
    for (const v of views) if (!signal.has(v.gameId)) signal.set(v.gameId, 0.5);

    const ids = [...signal.keys()];
    if (ids.length) {
      const [tags, genres, titles] = await Promise.all([
        db.select().from(schema.gameTag).where(inArray(schema.gameTag.gameId, ids)),
        db.select().from(schema.gameGenre).where(inArray(schema.gameGenre.gameId, ids)),
        db.select({ id: schema.game.id, title: schema.game.title }).from(schema.game).where(inArray(schema.game.id, ids)),
      ]);
      for (const t of tags) weights.set(`t:${t.tagId}`, (weights.get(`t:${t.tagId}`) ?? 0) + (signal.get(t.gameId) ?? 0) * t.weight);
      for (const g of genres) weights.set(`g:${g.genreId}`, (weights.get(`g:${g.genreId}`) ?? 0) + 2 * (signal.get(g.gameId) ?? 0));
      // strongest positive game is used for "because you played/liked X"
      const top = [...signal.entries()].sort((a, b) => b[1] - a[1])[0];
      if (top && top[1] > 0) reasonsFor.set("top", titles.find((t) => t.id === top[0])?.title ?? "");
    }
  }

  if (!weights.size) return defaultRecommendations(limit, [...owned]);

  const candidates = await db
    .select()
    .from(schema.game)
    .where(and(PUBLIC, owned.size ? notInArray(schema.game.id, [...owned]) : undefined));
  if (!candidates.length) return [];
  const cids = candidates.map((c) => c.id);
  const [ctags, cgenres, tagNames, genreNames] = await Promise.all([
    db.select().from(schema.gameTag).where(inArray(schema.gameTag.gameId, cids)),
    db.select().from(schema.gameGenre).where(inArray(schema.gameGenre.gameId, cids)),
    db.select().from(schema.tag),
    db.select().from(schema.genre),
  ]);
  const norm = Math.sqrt([...weights.values()].reduce((s, w) => s + w * w, 0)) || 1;
  const scored = candidates.map((c) => {
    let score = 0;
    const matched: { name: string; w: number }[] = [];
    for (const t of ctags.filter((x) => x.gameId === c.id)) {
      const w = weights.get(`t:${t.tagId}`) ?? 0;
      score += w * t.weight;
      if (w > 0) matched.push({ name: tagNames.find((n) => n.id === t.tagId)?.name ?? "", w });
    }
    for (const g of cgenres.filter((x) => x.gameId === c.id)) {
      const w = weights.get(`g:${g.genreId}`) ?? 0;
      score += 2 * w;
      if (w > 0) matched.push({ name: genreNames.find((n) => n.id === g.genreId)?.name ?? "", w: w * 2 });
    }
    score = score / norm;
    score += Math.log1p(c.totalPlaySeconds / 3600) * 0.05 + (c.reviewCount ? (c.positiveReviewCount / c.reviewCount) * 0.1 : 0);
    const reasons = matched
      .sort((a, b) => b.w - a.w)
      .slice(0, 3)
      .map((m) => m.name)
      .filter((n) => !["Free to Play", "Open Source", "HTML5"].includes(n));
    return { c, score, reasons };
  });
  const top = scored.filter((s) => s.score > 0).sort((a, b) => b.score - a.score).slice(0, limit);
  const cards = await hydrateCards(top.map((t) => t.c));
  const because = reasonsFor.get("top");
  const out = cards.map((card, i) => ({
    ...card,
    reasons: [because ? `Similar to ${because}` : null, top[i].reasons.length ? `Matches your tags: ${top[i].reasons.join(", ")}` : null].filter(Boolean) as string[],
  }));
  if (out.length < limit) {
    const fill = await defaultRecommendations(limit - out.length, [...owned, ...out.map((o) => o.id)]);
    out.push(...fill);
  }
  return out;
}

async function defaultRecommendations(limit: number, exclude: string[]): Promise<Recommendation[]> {
  const rows = await db
    .select()
    .from(schema.game)
    .where(and(PUBLIC, exclude.length ? notInArray(schema.game.id, exclude) : undefined))
    .orderBy(
      sql`${schema.game.featuredRank} ASC NULLS LAST`,
      sql`${schema.game.totalPlaySeconds} DESC`,
      sql`(SELECT r.stars FROM repository r WHERE r.id = ${schema.game.repositoryId}) DESC NULLS LAST`,
    )
    .limit(limit);
  const cards = await hydrateCards(rows);
  return cards.map((c) => ({ ...c, reasons: [rows.find((r) => r.id === c.id)?.featuredRank ? "Featured on GameDeck" : c.totalPlaySeconds > 0 ? "Popular with players" : "Popular on GitHub"] }));
}

/** Discovery queue: recommendations the user has not viewed or dismissed yet. */
export async function discoveryQueue(userId: string | null, limit = 12, seen: string[] = []) {
  let exclude = [...seen];
  if (userId) {
    const views = await db.select({ gameId: schema.gameView.gameId }).from(schema.gameView).where(and(eq(schema.gameView.userId, userId), eq(schema.gameView.queueDismissed, true)));
    exclude = [...exclude, ...views.map((v) => v.gameId)];
  }
  return recommend(userId, limit, { excludeIds: exclude });
}
