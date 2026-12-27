"use client";
import { ChevronDown, Grid3x3, Heart, Library as LibraryIcon, List, Search, Star } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { GameArt } from "@/components/ui/game-art";
import { cn } from "@/lib/format";
import type { LibraryItem } from "@/server/modules/library";

export type Collection = { id: string; name: string; count: number };

/** Steam-like library frame: a filterable game list on the left, content on the right. */
export function LibraryShell({ items, collections, children }: { items: LibraryItem[]; collections: Collection[]; children: React.ReactNode }) {
  const pathname = usePathname();
  const params = useSearchParams();
  const router = useRouter();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<Record<string, boolean>>({ favorites: true, all: true });
  const filter = params.get("filter") ?? "all";
  const filtered = useMemo(() => {
    let list = items;
    if (q) list = list.filter((i) => i.title.toLowerCase().includes(q.toLowerCase()));
    if (filter === "playable") list = list.filter((i) => i.playable);
    if (filter === "retro") list = list.filter((i) => i.kind === "retro");
    if (filter === "html5") list = list.filter((i) => i.kind === "html5");
    return [...list].sort((a, b) => a.title.localeCompare(b.title));
  }, [items, q, filter]);
  const favorites = filtered.filter((i) => i.favorite);
  const activeSlug = pathname?.startsWith("/library/game/") ? pathname.split("/")[3] : null;

  const Item = ({ g }: { g: LibraryItem }) => (
    <li>
      <Link
        href={`/library/game/${g.slug}`}
        aria-current={activeSlug === g.slug ? "page" : undefined}
        className={cn("flex items-center gap-2 rounded-[2px] px-2 py-1 text-[13px]", activeSlug === g.slug ? "bg-[#3d4450] text-white" : g.playable ? "text-[#c7d5e0] hover:bg-white/5 hover:text-white" : "text-gd-dim hover:bg-white/5")}
      >
        <span className="relative h-4 w-4 shrink-0 overflow-hidden rounded-[2px]">
          <GameArt src={g.art.capsule} title="" slug={g.slug} platform={g.platform} sizes="16px" />
        </span>
        <span className="truncate">{g.title}</span>
        {g.updateAvailable && <span className="ml-auto h-2 w-2 shrink-0 rounded-full bg-[#1a9fff]" title="Update available" />}
      </Link>
    </li>
  );

  const Group = ({ id, label, list }: { id: string; label: string; list: LibraryItem[] }) => (
    <div>
      <button onClick={() => setOpen((o) => ({ ...o, [id]: !o[id] }))} className="flex w-full items-center gap-1 px-2 py-1.5 text-[11px] font-bold uppercase tracking-wider text-[#8f98a0] hover:text-white" aria-expanded={open[id] ?? false}>
        <ChevronDown className={cn("h-3 w-3 transition-transform", !(open[id] ?? false) && "-rotate-90")} /> {label} <span className="font-normal">({list.length})</span>
      </button>
      {(open[id] ?? false) && <ul>{list.map((g) => <Item key={g.id} g={g} />)}</ul>}
    </div>
  );

  return (
    <div className="gd-library-bg min-h-[calc(100vh-58px)]">
      <div className="mx-auto flex max-w-[1600px]">
        <aside className="sticky top-[58px] hidden h-[calc(100vh-58px)] w-[280px] shrink-0 flex-col border-r border-black/40 bg-[#23262e]/80 md:flex" aria-label="Your games">
          <div className="flex items-center gap-1 border-b border-black/30 p-2">
            <Link href="/library" className={cn("flex flex-1 items-center gap-2 rounded-[2px] px-2 py-1.5 text-[13px] font-bold uppercase tracking-wide", pathname === "/library" ? "bg-[#3d4450] text-white" : "text-[#c7d5e0] hover:bg-white/5")}>
              <LibraryIcon className="h-4 w-4" /> Home
            </Link>
          </div>
          <div className="flex items-center gap-1 p-2">
            <label className="flex flex-1 items-center gap-1.5 rounded-[2px] bg-[#1a1c22] px-2">
              <Search className="h-3.5 w-3.5 text-gd-dim" aria-hidden />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search" aria-label="Search your library" className="h-7 w-full bg-transparent text-[13px] text-white placeholder:text-gd-dim focus:outline-none" />
            </label>
            <select
              aria-label="Filter your library"
              value={filter}
              onChange={(e) => {
                const next = new URLSearchParams(params.toString());
                if (e.target.value === "all") next.delete("filter");
                else next.set("filter", e.target.value);
                router.replace(`${pathname}?${next.toString()}`);
              }}
              className="h-7 rounded-[2px] bg-[#1a1c22] px-1 text-[12px] text-[#c7d5e0]"
            >
              <option value="all">All</option>
              <option value="playable">Playable</option>
              <option value="html5">HTML5</option>
              <option value="retro">Retro</option>
            </select>
          </div>
          <nav className="flex-1 overflow-y-auto px-1 pb-4">
            {favorites.length > 0 && <Group id="favorites" label="Favorites" list={favorites} />}
            {collections.map((c) => (
              <Group key={c.id} id={c.id} label={c.name} list={filtered.filter((i) => i.collectionIds.includes(c.id))} />
            ))}
            <Group id="all" label="All games" list={filtered} />
            {!items.length && <p className="px-3 py-2 text-[12px] text-gd-dim">Your library is empty.</p>}
          </nav>
        </aside>
        <div className="min-w-0 flex-1">{children}</div>
      </div>
    </div>
  );
}

export function ViewToggle({ view, onChange }: { view: string; onChange: (v: "grid" | "list") => void }) {
  return (
    <div className="flex rounded-[2px] bg-black/30 p-0.5" role="group" aria-label="Library view">
      <button onClick={() => onChange("grid")} aria-pressed={view === "grid"} className={cn("rounded-[2px] p-1.5", view === "grid" ? "bg-[#3d4450] text-white" : "text-gd-dim hover:text-white")} aria-label="Grid view">
        <Grid3x3 className="h-4 w-4" />
      </button>
      <button onClick={() => onChange("list")} aria-pressed={view === "list"} className={cn("rounded-[2px] p-1.5", view === "list" ? "bg-[#3d4450] text-white" : "text-gd-dim hover:text-white")} aria-label="List view">
        <List className="h-4 w-4" />
      </button>
    </div>
  );
}

export { Heart, Star };
