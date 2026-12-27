/**
 * Content-based recommendations from what this browser knows: library and play time, favorites,
 * wishlist, reviews and recently viewed games. There is no data from other players, so nothing
 * here claims popularity.
 */
import { featured, GAMES, type Game } from "./data";
import type { State } from "./store";

export type Rec = { game: Game; reason: string; score: number };

function keys(g: Game) {
  return [...g.tags.map((t) => `t:${t.slug}`), ...g.genres.map((t) => `g:${t.slug}`), `p:${g.platform === "web" ? "web" : "retro"}`];
}

export function recommend(s: State, limit = 8): Rec[] {
  const weights = new Map<string, number>();
  const sourceOf = new Map<string, { slug: string; w: number }>();
  const add = (g: Game | undefined, w: number) => {
    if (!g) return;
    for (const k of keys(g)) {
      const mult = k.startsWith("g:") ? 2 : 1;
      weights.set(k, (weights.get(k) ?? 0) + w * mult);
    }
    const prev = sourceOf.get(g.slug);
    sourceOf.set(g.slug, { slug: g.slug, w: (prev?.w ?? 0) + w });
  };
  const bySlug = new Map(GAMES.map((g) => [g.slug, g]));
  for (const [slug, e] of Object.entries(s.library)) {
    if (e.hidden) continue;
    add(bySlug.get(slug), 1 + Math.log1p(e.playSeconds / 300) + (e.favorite ? 1.5 : 0));
  }
  for (const slug of Object.keys(s.wishlist)) add(bySlug.get(slug), 0.8);
  for (const [slug, r] of Object.entries(s.reviews)) add(bySlug.get(slug), r.recommended ? 1.5 : -2);
  s.recentlyViewed.slice(0, 8).forEach((slug, i) => add(bySlug.get(slug), 0.4 - i * 0.03));

  const exclude = new Set([...Object.keys(s.library), ...s.notInterested]);
  const candidates = GAMES.filter((g) => g.playable && !exclude.has(g.slug));
  if (!weights.size) return featured().filter((g) => !exclude.has(g.slug)).slice(0, limit).map((game) => ({ game, reason: "Featured on GameDeck", score: 0 }));

  const recs = candidates.map((g) => {
    let score = 0;
    const matched: string[] = [];
    for (const k of keys(g)) {
      const w = weights.get(k) ?? 0;
      score += w;
      if (w > 0.5 && !k.startsWith("p:")) matched.push(k);
    }
    // The single game in this browser's history that is most similar.
    let best: { title: string; overlap: number } | null = null;
    for (const src of sourceOf.values()) {
      const other = bySlug.get(src.slug);
      if (!other || src.w <= 0) continue;
      const ok = new Set(keys(other));
      const overlap = keys(g).filter((k) => ok.has(k) && !k.startsWith("p:")).length * src.w;
      if (!best || overlap > best.overlap) best = { title: other.title, overlap };
    }
    const names = matched
      .map((k) => [...g.tags, ...g.genres].find((r) => r.slug === k.slice(2))?.name)
      .filter(Boolean)
      .slice(0, 2) as string[];
    const reason = best && best.overlap > 0 ? `Similar to ${best.title}` : names.length ? `Matches your interests: ${names.join(", ")}` : "Something different to try";
    return { game: g, reason, score };
  });
  return recs.sort((a, b) => b.score - a.score || a.game.title.localeCompare(b.game.title)).slice(0, limit);
}

export function related(game: Game, limit = 6): Game[] {
  const mine = new Set(keys(game));
  return GAMES.filter((g) => g.slug !== game.slug)
    .map((g) => ({ g, score: keys(g).filter((k) => mine.has(k)).reduce((n, k) => n + (k.startsWith("g:") ? 2 : 1), 0) + (g.playable ? 0.5 : 0) }))
    .sort((a, b) => b.score - a.score || a.g.title.localeCompare(b.g.title))
    .slice(0, limit)
    .map((x) => x.g);
}

export function searchGames(q: string): Game[] {
  const term = q.trim().toLowerCase();
  if (!term) return [];
  const words = term.split(/\s+/);
  return GAMES.map((g) => {
    const hay = [g.title, g.developer, g.shortDescription, g.platform, g.kind, ...g.tags.map((t) => t.name), ...g.genres.map((t) => t.name), g.repo.fullName].join(" ").toLowerCase();
    let score = 0;
    if (g.title.toLowerCase() === term) score += 100;
    if (g.title.toLowerCase().startsWith(term)) score += 40;
    if (g.title.toLowerCase().includes(term)) score += 20;
    for (const w of words) if (hay.includes(w)) score += 5;
    if (!words.every((w) => hay.includes(w))) score = g.title.toLowerCase().includes(term) ? score : 0;
    return { g, score };
  })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || a.g.title.localeCompare(b.g.title))
    .map((x) => x.g);
}
