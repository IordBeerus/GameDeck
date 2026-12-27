"use client";
import { FolderPlus, Pencil, Play, Star, Trash2 } from "lucide-react";
import { DateText, TimeAgo } from "@/components/ui/time";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { GameArt } from "@/components/ui/game-art";
import { EmptyState } from "@/components/ui/misc";
import { useSettings, useToast } from "@/components/providers";
import { api } from "@/lib/api";
import { cn, formatDate, formatPlaytime, PLATFORM_LABEL, timeAgo } from "@/lib/format";
import type { LibraryItem } from "@/server/modules/library";
import { ViewToggle, type Collection } from "./library-shell";

type Sort = "title" | "recent" | "playtime" | "added";

function PortraitTile({ g }: { g: LibraryItem }) {
  return (
    <div className="group relative">
      <Link href={`/library/game/${g.slug}`} className="block overflow-hidden rounded-[3px] shadow-lg shadow-black/50 gd-card-hover" aria-label={`${g.title} in your library`}>
        <div className="relative aspect-[2/3] w-full">
          {g.art.capsule ? (
            <>
              <GameArt src={g.art.capsule} title={g.title} slug={g.slug} platform={g.platform} sizes="200px" className="absolute inset-0" />
              <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/20 to-transparent" />
              <span className="absolute inset-x-0 bottom-0 p-2.5 font-[family-name:var(--font-display)] text-[15px] font-bold leading-tight text-white drop-shadow">{g.title}</span>
            </>
          ) : (
            <GameArt src={null} title={g.title} slug={g.slug} platform={g.platform} variant="portrait" />
          )}
          {g.favorite && <Star className="absolute right-2 top-2 h-4 w-4 fill-[#f0c040] text-[#f0c040] drop-shadow" aria-label="Favorite" />}
          {g.updateAvailable && <span className="absolute left-2 top-2 rounded-[2px] bg-[#1a9fff] px-1.5 py-0.5 text-[10px] font-bold uppercase text-white">Updated</span>}
          {!g.playable && <span className="absolute left-2 top-2 rounded-[2px] bg-black/70 px-1.5 py-0.5 text-[10px] text-gd-muted">Not playable</span>}
        </div>
      </Link>
      {g.playable && (
        <Link href={`/play/${g.slug}`} className="absolute bottom-12 left-1/2 hidden -translate-x-1/2 items-center gap-1 rounded-[2px] bg-gradient-to-r from-[#75b022] to-[#588a1b] px-4 py-2 text-[13px] font-bold text-white shadow-lg group-focus-within:flex group-hover:flex" aria-label={`Play ${g.title}`}>
          <Play className="h-4 w-4 fill-current" /> PLAY
        </Link>
      )}
      <div className="mt-1.5 truncate text-[12px] text-gd-muted">{g.playtimeSeconds ? formatPlaytime(g.playtimeSeconds) : "Never played"}</div>
    </div>
  );
}

export function LibraryHome({ items, collections, defaultView }: { items: LibraryItem[]; collections: Collection[]; defaultView: "grid" | "list" }) {
  const { update } = useSettings();
  const params = useSearchParams();
  const router = useRouter();
  const toast = useToast();
  const [view, setView] = useState<"grid" | "list">(defaultView);
  const [sort, setSort] = useState<Sort>("title");
  const filter = params.get("filter") ?? "all";
  const visible = useMemo(() => {
    let list = items;
    if (filter === "playable") list = list.filter((i) => i.playable);
    if (filter === "retro") list = list.filter((i) => i.kind === "retro");
    if (filter === "html5") list = list.filter((i) => i.kind === "html5");
    const s: Record<Sort, (a: LibraryItem, b: LibraryItem) => number> = {
      title: (a, b) => a.title.localeCompare(b.title),
      recent: (a, b) => (b.lastPlayedAt ?? "").localeCompare(a.lastPlayedAt ?? ""),
      playtime: (a, b) => b.playtimeSeconds - a.playtimeSeconds,
      added: (a, b) => b.addedAt.localeCompare(a.addedAt),
    };
    return [...list].sort(s[sort]);
  }, [items, filter, sort]);
  const recent = items.filter((i) => i.lastPlayedAt).sort((a, b) => (b.lastPlayedAt ?? "").localeCompare(a.lastPlayedAt ?? "")).slice(0, 6);
  const mostPlayed = items.filter((i) => i.playtimeSeconds > 0).sort((a, b) => b.playtimeSeconds - a.playtimeSeconds).slice(0, 6);
  const favorites = items.filter((i) => i.favorite);

  const changeView = (v: "grid" | "list") => {
    setView(v);
    void update({ defaultLibraryView: v });
  };
  const newCollection = async () => {
    const name = window.prompt("Name your new collection");
    if (!name?.trim()) return;
    try {
      await api("/api/collections", { body: { name } });
      toast(`Collection “${name.trim()}” created — add games from their library page.`, "success");
      router.refresh();
    } catch (e) {
      toast((e as Error).message, "error");
    }
  };
  const renameCollection = async (c: Collection) => {
    const name = window.prompt("Rename collection", c.name);
    if (!name?.trim() || name === c.name) return;
    await api(`/api/collections/${c.id}`, { method: "PATCH", body: { name } }).catch((e) => toast(e.message, "error"));
    router.refresh();
  };
  const deleteCollection = async (c: Collection) => {
    if (!confirm(`Delete the collection “${c.name}”? The games stay in your library.`)) return;
    await api(`/api/collections/${c.id}`, { method: "DELETE" });
    router.refresh();
  };

  if (!items.length) {
    return (
      <div className="p-6">
        <EmptyState title="Your library is empty" action={<Link href="/" className="gd-btn gd-btn-blue">Browse the store</Link>}>
          Add games from the store with “Add to Library”. Games you play are tracked here with your playtime.
        </EmptyState>
      </div>
    );
  }

  const shelf = (title: string, list: LibraryItem[], id: string) =>
    list.length > 0 && (
      <section aria-labelledby={id}>
        <h2 id={id} className="mb-3 text-[13px] font-bold uppercase tracking-wider text-[#dcdedf]">{title}</h2>
        <div className="grid grid-cols-3 gap-4 sm:grid-cols-4 lg:grid-cols-6">{list.map((g) => <PortraitTile key={g.id} g={g} />)}</div>
      </section>
    );

  return (
    <div className="space-y-10 p-4 md:p-6">
      {shelf("Recent games", recent, "recent-shelf")}
      {shelf("Favorites", favorites, "fav-shelf")}
      {shelf("Most played", mostPlayed, "mp-shelf")}

      <section aria-labelledby="collections-title">
        <div className="mb-3 flex items-center justify-between">
          <h2 id="collections-title" className="text-[13px] font-bold uppercase tracking-wider text-[#dcdedf]">Collections</h2>
          <button onClick={newCollection} className="gd-btn gd-btn-dark min-h-[28px] text-[12px]"><FolderPlus className="h-4 w-4" /> New collection</button>
        </div>
        {collections.length ? (
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {collections.map((c) => (
              <div key={c.id} className="flex items-center justify-between rounded-[2px] bg-black/25 px-3 py-2.5">
                <span className="text-[14px] text-white">{c.name} <span className="text-[12px] text-gd-dim">({c.count})</span></span>
                <span className="flex gap-1">
                  <button onClick={() => renameCollection(c)} className="rounded-[2px] p-1.5 text-gd-dim hover:bg-white/10 hover:text-white" aria-label={`Rename ${c.name}`}><Pencil className="h-3.5 w-3.5" /></button>
                  <button onClick={() => deleteCollection(c)} className="rounded-[2px] p-1.5 text-gd-dim hover:bg-white/10 hover:text-white" aria-label={`Delete ${c.name}`}><Trash2 className="h-3.5 w-3.5" /></button>
                </span>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-[13px] text-gd-muted">Group games however you like — create a collection, then add games from their library page.</p>
        )}
      </section>

      <section aria-labelledby="all-title">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 id="all-title" className="text-[13px] font-bold uppercase tracking-wider text-[#dcdedf]">All games ({visible.length})</h2>
          <div className="flex items-center gap-2">
            <label className="flex items-center gap-1.5 text-[12px] text-gd-muted">
              Sort by
              <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} className="rounded-[2px] bg-black/40 px-2 py-1 text-[12px] text-white">
                <option value="title">Alphabetical</option>
                <option value="recent">Last played</option>
                <option value="playtime">Hours played</option>
                <option value="added">Date added</option>
              </select>
            </label>
            <ViewToggle view={view} onChange={changeView} />
          </div>
        </div>
        {view === "grid" ? (
          <div className="grid grid-cols-3 gap-4 sm:grid-cols-4 lg:grid-cols-6 2xl:grid-cols-8">{visible.map((g) => <PortraitTile key={g.id} g={g} />)}</div>
        ) : (
          <div className="overflow-x-auto rounded-[2px] bg-black/20">
            <table className="w-full min-w-[640px] text-left text-[13px]">
              <thead className="text-[11px] uppercase tracking-wider text-gd-dim">
                <tr className="border-b border-white/5">
                  <th className="px-3 py-2 font-normal">Game</th>
                  <th className="px-3 py-2 font-normal">Platform</th>
                  <th className="px-3 py-2 font-normal">Hours played</th>
                  <th className="px-3 py-2 font-normal">Last played</th>
                  <th className="px-3 py-2 font-normal">Added</th>
                  <th className="px-3 py-2" />
                </tr>
              </thead>
              <tbody>
                {visible.map((g) => (
                  <tr key={g.id} className="border-b border-white/5 hover:bg-white/5">
                    <td className="px-3 py-1.5">
                      <Link href={`/library/game/${g.slug}`} className="flex items-center gap-2 text-white hover:text-gd-link">
                        <span className="relative h-[30px] w-[64px] shrink-0 overflow-hidden rounded-[2px]"><GameArt src={g.art.capsule} title={g.title} slug={g.slug} platform={g.platform} sizes="64px" /></span>
                        <span className="truncate">{g.title}</span>
                        {g.favorite && <Star className="h-3 w-3 shrink-0 fill-[#f0c040] text-[#f0c040]" />}
                      </Link>
                    </td>
                    <td className="px-3 py-1.5 text-gd-muted">{PLATFORM_LABEL[g.platform]}</td>
                    <td className="px-3 py-1.5 text-gd-muted">{formatPlaytime(g.playtimeSeconds)}</td>
                    <td className="px-3 py-1.5 text-gd-muted">{g.lastPlayedAt ? <TimeAgo date={g.lastPlayedAt} /> : "Never"}</td>
                    <td className="px-3 py-1.5 text-gd-muted"><DateText date={g.addedAt} /></td>
                    <td className="px-3 py-1.5 text-right">
                      {g.playable ? (
                        <Link href={`/play/${g.slug}`} className="gd-btn gd-btn-green min-h-[26px] px-2.5 text-[12px]"><Play className="h-3 w-3 fill-current" /> Play</Link>
                      ) : (
                        <span className={cn("text-[11px] text-gd-dim")}>No browser build</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
