import { useSyncExternalStore } from "react";
/** The catalog embedded in GameDeck.html by scripts/build-single-file.ts. */
export type Ref = { name: string; slug: string };
export type Controls = { items?: { keys: string; action: string }[]; notes?: string; source?: string } | null;
export type Compat = { wasm?: boolean; audio?: boolean; mouse?: boolean; touch?: boolean; webgl?: boolean; gamepad?: boolean; keyboard?: boolean } | null;
export type Shot = { id: string; caption: string; width: number | null; height: number | null };

export type Game = {
  slug: string;
  title: string;
  kind: "html5" | "retro";
  platform: "web" | "nes" | "gb" | "gbc";
  shortDescription: string;
  descriptionHtml: string;
  developer: string;
  developerUrl: string | null;
  tags: Ref[];
  genres: Ref[];
  controls: Controls;
  compat: Compat;
  releaseDate: string | null;
  lastUpdatedAt: string | null;
  featuredRank: number | null;
  license: { spdx: string | null; name: string | null; note: string | null; text: string | null };
  attribution: string;
  repo: {
    fullName: string;
    url: string;
    homepage: string | null;
    stars: number | null;
    forks: number | null;
    archived: boolean;
    createdAt: string | null;
    pushedAt: string | null;
    syncedAt: string | null;
    language: string | null;
  };
  version: { label: string; ref: string | null; commit: string | null; source: string } | null;
  contributors: { login: string; contributions: number }[];
  releases: { tag: string; name: string | null; publishedAt: string | null }[];
  screenshots: Shot[];
  playable: boolean;
  unplayableReason: string | null;
  package: { id: string; rawBytes: number; packedBytes: number; fileCount: number; notes: string[] } | null;
  adapter: string;
  /** Web ports from the webportlist catalog that run on their own site (shown in the player frame). */
  externalUrl?: string;
  /** Present for games the person added themselves (stored in this browser, not in the file). */
  userAdded?: {
    id: string;
    addedAt: string;
    source: "file" | "github";
    sourceLabel: string;
    rights: "own" | "license" | "permission" | null;
  };
};

export type EmulatorNotice = { name: string; version: string; license: string; url: string; text: string };

type Embedded = { catalog: Game[]; images: Record<string, string>; emulatorNotices: EmulatorNotice[]; trademark: string };

function load(): Embedded {
  const el = document.getElementById("gd-data");
  try {
    return JSON.parse(el?.textContent ?? "") as Embedded;
  } catch {
    return { catalog: [], images: {}, emulatorNotices: [], trademark: "" };
  }
}

const embedded = load();
export const GAMES: Game[] = embedded.catalog;
export const IMAGES = embedded.images;
export const EMULATORS = embedded.emulatorNotices;
export const TRADEMARK = embedded.trademark;
export const BUILD: { builtAt: string; games: number } = __BUILD_INFO__;
export const BY_SLUG = new Map(GAMES.map((g) => [g.slug, g]));
export const BUILT_IN_COUNT = GAMES.length;

/* Games added by the person are merged into the same catalog when they load. */
let catalogVersion = 0;
const catalogListeners = new Set<() => void>();
export function setUserGames(games: Game[], images: Record<string, string>) {
  for (let i = GAMES.length - 1; i >= 0; i--) if (GAMES[i].userAdded) GAMES.splice(i, 1);
  for (const k of Object.keys(IMAGES)) if (k.startsWith("user-")) delete IMAGES[k];
  BY_SLUG.clear();
  GAMES.push(...games);
  Object.assign(IMAGES, images);
  for (const g of GAMES) BY_SLUG.set(g.slug, g);
  catalogVersion++;
  catalogListeners.forEach((l) => l());
}
export function useCatalogVersion() {
  return useSyncExternalStore(
    (cb) => {
      catalogListeners.add(cb);
      return () => catalogListeners.delete(cb);
    },
    () => catalogVersion,
  );
}
export const userGames = () => GAMES.filter((g) => g.userAdded);

export const PLATFORM_LABEL: Record<string, string> = { web: "HTML5", nes: "NES", gb: "Game Boy", gbc: "Game Boy Color" };
export const PLATFORM_SHORT: Record<string, string> = { web: "HTML5", nes: "NES", gb: "GB", gbc: "GBC" };

export function imageUrl(id: string | undefined | null) {
  return id ? (IMAGES[id] ?? null) : null;
}
export function capsuleOf(g: Game) {
  return imageUrl(g.screenshots[0]?.id);
}

/** Every genre and tag in the catalog, with how many games carry it. */
export function facets() {
  const genres = new Map<string, { ref: Ref; count: number }>();
  const tags = new Map<string, { ref: Ref; count: number }>();
  for (const g of GAMES) {
    for (const r of g.genres) genres.set(r.slug, { ref: r, count: (genres.get(r.slug)?.count ?? 0) + 1 });
    for (const r of g.tags) tags.set(r.slug, { ref: r, count: (tags.get(r.slug)?.count ?? 0) + 1 });
  }
  const sort = (m: Map<string, { ref: Ref; count: number }>) => [...m.values()].sort((a, b) => b.count - a.count || a.ref.name.localeCompare(b.ref.name));
  return { genres: sort(genres), tags: sort(tags) };
}

export function featured() {
  return [...GAMES].filter((g) => g.playable).sort((a, b) => (a.featuredRank ?? 999) - (b.featuredRank ?? 999) || a.title.localeCompare(b.title));
}
