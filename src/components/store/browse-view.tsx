import { SlidersHorizontal } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { GameRow } from "@/components/game/game-card";
import { StoreNav } from "@/components/nav/store-nav";
import { EmptyState, PageContainer, Pagination } from "@/components/ui/misc";
import { cn, PLATFORM_LABEL } from "@/lib/format";
import { getFacets, listGames, type BrowseFilters } from "@/server/modules/catalog/queries";
import { SortSelect, SearchRefine } from "./browse-controls";

const SORTS = [
  { value: "relevance", label: "Relevance" },
  { value: "newest", label: "Recently added" },
  { value: "updated", label: "Recently updated" },
  { value: "stars", label: "GitHub stars" },
  { value: "rating", label: "User reviews" },
  { value: "played", label: "Most played" },
  { value: "title", label: "Name" },
];

export async function BrowseView({ params, title, basePath }: { params: Record<string, string | undefined>; title: string; basePath: string }) {
  const filters: BrowseFilters = {
    q: params.q,
    genre: params.genre,
    tag: params.tag,
    platform: params.platform,
    license: params.license,
    playable: params.playable === "1",
    sort: (params.sort as BrowseFilters["sort"]) ?? (params.q ? "relevance" : "relevance"),
    page: Number(params.page ?? 1),
    pageSize: 25,
  };
  const [result, facets] = await Promise.all([listGames(filters), getFacets()]);

  const href = (patch: Record<string, string | undefined | null>) => {
    const next = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...params, ...patch })) if (v && k !== "page") next.set(k, v);
    if (patch.page) next.set("page", patch.page);
    const s = next.toString();
    return s ? `${basePath}?${s}` : basePath;
  };
  const activeChips = [
    params.q && { key: "q", label: `“${params.q}”` },
    params.genre && { key: "genre", label: facets.genres.find((g) => g.slug === params.genre)?.name ?? params.genre },
    params.tag && { key: "tag", label: facets.tags.find((t) => t.slug === params.tag)?.name ?? params.tag },
    params.platform && { key: "platform", label: params.platform === "retro" ? "Retro" : params.platform === "html5" ? "HTML5" : (PLATFORM_LABEL[params.platform] ?? params.platform) },
    params.license && { key: "license", label: params.license },
    params.playable === "1" && { key: "playable", label: "Playable in browser" },
  ].filter(Boolean) as { key: string; label: string }[];

  const filterLink = (active: boolean) => cn("flex items-center justify-between rounded-[2px] px-2 py-1 text-[12px]", active ? "bg-gd-tagbg text-white" : "text-[#c7d5e0] hover:bg-white/5 hover:text-white");

  const sidebar = (
    <div className="flex flex-col gap-4">
      <SearchRefine defaultValue={params.q ?? ""} basePath={basePath} params={params} />
      <div className="gd-panel rounded-[2px] p-3">
        <h3 className="mb-2 text-[11px] uppercase tracking-wider text-gd-link">Narrow by platform</h3>
        {[
          { v: "html5", l: "HTML5" },
          { v: "retro", l: "All retro" },
          { v: "nes", l: "NES homebrew" },
          { v: "gb", l: "Game Boy homebrew" },
        ].map((p) => (
          <Link key={p.v} href={href({ platform: params.platform === p.v ? null : p.v })} className={filterLink(params.platform === p.v)} aria-pressed={params.platform === p.v}>
            {p.l}
          </Link>
        ))}
        <Link href={href({ playable: params.playable === "1" ? null : "1" })} className={cn(filterLink(params.playable === "1"), "mt-1")} aria-pressed={params.playable === "1"}>
          Playable in browser only
        </Link>
      </div>
      <div className="gd-panel rounded-[2px] p-3">
        <h3 className="mb-2 text-[11px] uppercase tracking-wider text-gd-link">Narrow by genre</h3>
        {facets.genres.map((g) => (
          <Link key={g.slug} href={href({ genre: params.genre === g.slug ? null : g.slug })} className={filterLink(params.genre === g.slug)} aria-pressed={params.genre === g.slug}>
            {g.name} <span className="text-gd-dim">{g.count}</span>
          </Link>
        ))}
      </div>
      <div className="gd-panel rounded-[2px] p-3">
        <h3 className="mb-2 text-[11px] uppercase tracking-wider text-gd-link">Narrow by tag</h3>
        <div className="flex flex-wrap gap-1">
          {facets.tags.slice(0, 30).map((t) => (
            <Link key={t.slug} href={href({ tag: params.tag === t.slug ? null : t.slug })} className={cn("gd-tag", params.tag === t.slug && "!bg-gd-tag !text-white")} aria-pressed={params.tag === t.slug}>
              {t.name}
            </Link>
          ))}
        </div>
      </div>
      <div className="gd-panel rounded-[2px] p-3">
        <h3 className="mb-2 text-[11px] uppercase tracking-wider text-gd-link">Narrow by license</h3>
        {facets.licenses.map((l) => (
          <Link key={l.license} href={href({ license: params.license === l.license ? null : l.license })} className={filterLink(params.license === l.license)} aria-pressed={params.license === l.license}>
            {l.license} <span className="text-gd-dim">{l.count}</span>
          </Link>
        ))}
      </div>
    </div>
  );

  return (
    <div>
      <Suspense>
        <StoreNav />
      </Suspense>
      <PageContainer>
        <nav aria-label="Breadcrumb" className="mb-1 text-[12px] text-gd-dim">
          <Link href="/" className="hover:text-white">Store</Link> <span aria-hidden>›</span> <span>{title}</span>
        </nav>
        <h1 className="mb-4 font-[family-name:var(--font-display)] text-[26px] text-white">{title}</h1>
        <div className="flex flex-col gap-5 lg:flex-row-reverse">
          <aside className="w-full shrink-0 lg:w-[270px]" aria-label="Filters">
            <details className="group lg:hidden">
              <summary className="gd-btn gd-btn-dark mb-3 w-full cursor-pointer list-none">
                <SlidersHorizontal className="h-4 w-4" /> Filters {activeChips.length ? `(${activeChips.length})` : ""}
              </summary>
              {sidebar}
            </details>
            <div className="hidden lg:block">{sidebar}</div>
          </aside>
          <section className="min-w-0 flex-1" aria-label="Results">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-[2px] bg-black/20 px-3 py-2">
              <span className="text-[13px] text-gd-muted" aria-live="polite">
                {result.total.toLocaleString()} result{result.total === 1 ? "" : "s"} match your search.
              </span>
              <SortSelect value={filters.sort ?? "relevance"} options={SORTS} />
            </div>
            {activeChips.length > 0 && (
              <div className="mb-3 flex flex-wrap items-center gap-1.5">
                {activeChips.map((c) => (
                  <Link key={c.key} href={href({ [c.key]: null })} className="gd-btn gd-btn-soft min-h-[24px] px-2 text-[12px]" aria-label={`Remove filter ${c.label}`}>
                    {c.label} <span aria-hidden>×</span>
                  </Link>
                ))}
                <Link href={basePath} className="ml-1 text-[12px] text-gd-link hover:text-white">
                  Clear all
                </Link>
              </div>
            )}
            {result.items.length ? (
              <div className="flex flex-col gap-1.5">
                {result.items.map((g) => (
                  <GameRow key={g.id} game={g} />
                ))}
              </div>
            ) : (
              <EmptyState title="No games match these filters" action={<Link href={basePath} className="gd-btn gd-btn-blue">Clear filters</Link>}>
                Try a different search, remove a filter, or browse the full catalog.
              </EmptyState>
            )}
            <Pagination page={result.page} pages={result.pages} hrefFor={(p) => href({ page: String(p) })} />
          </section>
        </div>
      </PageContainer>
    </div>
  );
}
