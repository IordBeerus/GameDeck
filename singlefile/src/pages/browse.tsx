import { LayoutGrid, List, Search, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { GameCard, GameRow, PlayButton } from "../components/cards";
import { facets, GAMES, PLATFORM_LABEL, type Game } from "../data";
import { searchGames } from "../recommend";
import { useStore } from "../store";
import { cn, EmptyState, Link, navigate, Page } from "../ui";

type Sort = "relevance" | "title" | "updated" | "created" | "stars" | "played";
const FEATURES: { key: string; label: string; test: (g: Game) => boolean }[] = [
  { key: "playable", label: "Playable in this file", test: (g) => g.playable && !g.externalUrl },
  { key: "added", label: "Added by you", test: (g) => !!g.userAdded },
  { key: "touch", label: "Touch screens", test: (g) => !!g.compat?.touch },
  { key: "gamepad", label: "Gamepad", test: (g) => !!g.compat?.gamepad },
  { key: "keyboard", label: "Keyboard", test: (g) => !!g.compat?.keyboard },
  { key: "mouse", label: "Mouse", test: (g) => !!g.compat?.mouse },
  { key: "webgl", label: "3D (WebGL)", test: (g) => !!g.compat?.webgl },
];

export function BrowsePage({ params }: { params: URLSearchParams }) {
  const q = params.get("q") ?? "";
  const platform = params.get("platform") ?? "";
  const genre = params.get("genre") ?? "";
  const tag = params.get("tag") ?? "";
  const feature = params.getAll("f");
  const sort = (params.get("sort") as Sort) || (q ? "relevance" : "title");
  const view = params.get("view") === "grid" ? "grid" : "list";
  const library = useStore((s) => s.library);
  const { genres, tags } = useMemo(facets, []);
  const [draft, setDraft] = useState(q);
  useEffect(() => setDraft(q), [q]);
  const [showAllTags, setShowAllTags] = useState(false);

  const set = (patch: Record<string, string | string[] | null>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) {
      next.delete(k);
      if (Array.isArray(v)) v.forEach((x) => next.append(k, x));
      else if (v) next.set(k, v);
    }
    const s = next.toString();
    navigate(`/browse${s ? `?${s}` : ""}`, true);
  };

  const results = useMemo(() => {
    let list = q ? searchGames(q) : [...GAMES];
    if (platform === "html5") list = list.filter((g) => g.platform === "web");
    else if (platform === "retro") list = list.filter((g) => g.platform !== "web");
    else if (platform) list = list.filter((g) => g.platform === platform);
    if (genre) list = list.filter((g) => g.genres.some((x) => x.slug === genre));
    if (tag) list = list.filter((g) => g.tags.some((x) => x.slug === tag));
    for (const f of feature) {
      const def = FEATURES.find((x) => x.key === f);
      if (def) list = list.filter(def.test);
    }
    const by: Record<Sort, (a: Game, b: Game) => number> = {
      relevance: () => 0,
      title: (a, b) => a.title.localeCompare(b.title),
      updated: (a, b) => (b.repo.pushedAt ?? "").localeCompare(a.repo.pushedAt ?? ""),
      created: (a, b) => (b.repo.createdAt ?? "").localeCompare(a.repo.createdAt ?? ""),
      stars: (a, b) => (b.repo.stars ?? -1) - (a.repo.stars ?? -1),
      played: (a, b) => (library[b.slug]?.playSeconds ?? 0) - (library[a.slug]?.playSeconds ?? 0),
    };
    return sort === "relevance" ? list : list.sort(by[sort]);
  }, [q, platform, genre, tag, feature.join(","), sort, library]);

  const genreName = genres.find((g) => g.ref.slug === genre)?.ref.name;
  const tagName = tags.find((g) => g.ref.slug === tag)?.ref.name;
  const platformName = platform === "html5" ? "HTML5" : platform === "retro" ? "Retro" : PLATFORM_LABEL[platform];
  const chips = [
    q && { label: `“${q}”`, clear: () => set({ q: null, sort: null }) },
    platform && { label: platformName, clear: () => set({ platform: null }) },
    genre && { label: genreName ?? genre, clear: () => set({ genre: null }) },
    tag && { label: tagName ?? tag, clear: () => set({ tag: null }) },
    ...feature.map((f) => ({ label: FEATURES.find((x) => x.key === f)?.label ?? f, clear: () => set({ f: feature.filter((x) => x !== f) }) })),
  ].filter(Boolean) as { label: string; clear: () => void }[];
  const title = q ? `Search results for “${q}”` : genreName ? `${genreName} games` : tagName ? `Games tagged ${tagName}` : platformName ? `${platformName} games` : "All games";

  return (
    <Page>
      <h1 className="mb-3 text-[24px] font-normal text-white">{title}</h1>
      <div className="grid grid-cols-1 gap-5 md:grid-cols-[minmax(0,1fr)_240px]">
        <div>
          <form
            className="mb-3 flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              set({ q: draft.trim() || null, sort: null });
            }}
          >
            <label htmlFor="browse-q" className="sr-only">Search games</label>
            <input id="browse-q" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Search by title, developer, tag or genre" className="gd-input" />
            <button className="gd-btn gd-btn-blue"><Search className="h-4 w-4" /> Search</button>
          </form>
          <div className="mb-3 flex flex-wrap items-center gap-2 text-[13px]">
            <span className="text-gd-muted">{results.length} result{results.length === 1 ? "" : "s"}</span>
            {chips.map((c) => (
              <button key={c.label} onClick={c.clear} className="inline-flex items-center gap-1 rounded-[2px] bg-gd-tagbg px-2 py-0.5 text-gd-tag hover:text-white" aria-label={`Remove filter ${c.label}`}>
                {c.label} <X className="h-3 w-3" />
              </button>
            ))}
            {chips.length > 1 && <button onClick={() => navigate("/browse", true)} className="text-[12px] text-gd-link hover:text-white">Clear all</button>}
            <div className="ml-auto flex items-center gap-2">
              <label htmlFor="sort" className="text-gd-muted">Sort by</label>
              <select id="sort" value={sort} onChange={(e) => set({ sort: e.target.value })} className="gd-input h-[30px] w-auto py-0">
                {q && <option value="relevance">Relevance</option>}
                <option value="title">Name</option>
                <option value="updated">Recently updated</option>
                <option value="created">Newest repository</option>
                <option value="stars">GitHub stars</option>
                <option value="played">Most played by you</option>
              </select>
              <div className="flex" role="group" aria-label="Layout">
                <button onClick={() => set({ view: null })} className={cn("rounded-l-[2px] p-1.5", view === "list" ? "bg-gd-tagbg text-white" : "bg-black/30 text-gd-muted")} aria-pressed={view === "list"} aria-label="List view"><List className="h-4 w-4" /></button>
                <button onClick={() => set({ view: "grid" })} className={cn("rounded-r-[2px] p-1.5", view === "grid" ? "bg-gd-tagbg text-white" : "bg-black/30 text-gd-muted")} aria-pressed={view === "grid"} aria-label="Grid view"><LayoutGrid className="h-4 w-4" /></button>
              </div>
            </div>
          </div>
          {results.length === 0 ? (
            <EmptyState title="No games match" action={<Link to="/browse" className="gd-btn gd-btn-blue">Show all games</Link>}>
              Try fewer filters or a different search.
            </EmptyState>
          ) : view === "grid" ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {results.map((g, i) => (
                <GameCard key={g.slug} game={g} previewSide={i % 3 === 2 ? "left" : "right"} />
              ))}
            </div>
          ) : (
            <div className="space-y-1.5">
              {results.map((g) => (
                <GameRow
                  key={g.slug}
                  game={g}
                  right={
                    <>
                      <PlayButton game={g} />
                      <span className="hidden text-[11px] text-gd-dim sm:block">{g.repo.stars != null ? `★ ${g.repo.stars.toLocaleString()} on GitHub` : ""}</span>
                    </>
                  }
                />
              ))}
            </div>
          )}
        </div>

        <aside className="space-y-4" aria-label="Filters">
          <FilterGroup title="Platform">
            {[
              ["", "Any"],
              ["html5", "HTML5"],
              ["retro", "All retro"],
              ...(["nes", "gb", "gbc"] as const).filter((p) => GAMES.some((g) => g.platform === p)).map((p) => [p, PLATFORM_LABEL[p]]),
            ].map(([v, label]) => (
              <label key={v} className="flex cursor-pointer items-center gap-2 py-0.5 text-[13px] text-gd-text hover:text-white">
                <input type="radio" name="platform" checked={platform === v} onChange={() => set({ platform: v || null })} className="accent-[#66c0f4]" />
                {label}
              </label>
            ))}
          </FilterGroup>
          <FilterGroup title="Features">
            {FEATURES.map((f) => (
              <label key={f.key} className="flex cursor-pointer items-center gap-2 py-0.5 text-[13px] text-gd-text hover:text-white">
                <input type="checkbox" checked={feature.includes(f.key)} onChange={(e) => set({ f: e.target.checked ? [...feature, f.key] : feature.filter((x) => x !== f.key) })} className="accent-[#66c0f4]" />
                {f.label}
              </label>
            ))}
          </FilterGroup>
          <FilterGroup title="Genre">
            {genres.map((g) => (
              <button key={g.ref.slug} onClick={() => set({ genre: genre === g.ref.slug ? null : g.ref.slug })} className={cn("flex w-full items-center justify-between rounded-[2px] px-1.5 py-0.5 text-left text-[13px]", genre === g.ref.slug ? "bg-gd-tagbg text-white" : "text-gd-text hover:text-white")} aria-pressed={genre === g.ref.slug}>
                {g.ref.name} <span className="text-[11px] text-gd-dim">{g.count}</span>
              </button>
            ))}
          </FilterGroup>
          <FilterGroup title="Tags">
            <div className="flex flex-wrap gap-1">
              {(showAllTags ? tags : tags.slice(0, 16)).map((t) => (
                <button key={t.ref.slug} onClick={() => set({ tag: tag === t.ref.slug ? null : t.ref.slug })} className={cn("gd-tag", tag === t.ref.slug && "!bg-gd-tag !text-white")} aria-pressed={tag === t.ref.slug}>
                  {t.ref.name}
                </button>
              ))}
            </div>
            {tags.length > 16 && (
              <button onClick={() => setShowAllTags(!showAllTags)} className="mt-2 text-[12px] text-gd-link hover:text-white">
                {showAllTags ? "Fewer tags" : `All ${tags.length} tags`}
              </button>
            )}
          </FilterGroup>
        </aside>
      </div>
    </Page>
  );
}

function FilterGroup({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="bg-black/20 p-3">
      <h2 className="mb-2 text-[12px] uppercase tracking-wider text-gd-muted">{title}</h2>
      {children}
    </div>
  );
}
