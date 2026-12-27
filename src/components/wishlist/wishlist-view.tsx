"use client";
import { ArrowDown, ArrowUp, Bell, GripVertical, Play, X } from "lucide-react";
import { DateText, TimeAgo } from "@/components/ui/time";
import Link from "next/link";
import { useMemo, useState } from "react";
import { GameArt } from "@/components/ui/game-art";
import { EmptyState } from "@/components/ui/misc";
import { PlatformBadge } from "@/components/ui/platform-badge";
import { ReviewBadge } from "@/components/ui/review-badge";
import { useToast } from "@/components/providers";
import { api } from "@/lib/api";
import { formatDate } from "@/lib/format";
import type { GameCardData } from "@/server/modules/catalog/queries";

type Item = GameCardData & { wishlistId: string; addedAt: string; position: number; awaitingPlayable: boolean };
type Sort = "position" | "added" | "title" | "rating";

export function WishlistView({ initial, genres }: { initial: Item[]; genres: { name: string; slug: string }[] }) {
  const toast = useToast();
  const [items, setItems] = useState(initial);
  const [sort, setSort] = useState<Sort>("position");
  const [genre, setGenre] = useState("");
  const [q, setQ] = useState("");
  const visible = useMemo(() => {
    let list = items.filter((i) => (!genre || i.genres.some((g) => g.slug === genre)) && (!q || i.title.toLowerCase().includes(q.toLowerCase())));
    if (sort === "added") list = [...list].sort((a, b) => b.addedAt.localeCompare(a.addedAt));
    if (sort === "title") list = [...list].sort((a, b) => a.title.localeCompare(b.title));
    if (sort === "rating") list = [...list].sort((a, b) => b.positiveReviewCount / (b.reviewCount || 1) - a.positiveReviewCount / (a.reviewCount || 1));
    return list;
  }, [items, sort, genre, q]);

  const remove = async (g: Item) => {
    setItems((l) => l.filter((x) => x.id !== g.id));
    try {
      await api("/api/wishlist", { method: "DELETE", body: { gameId: g.id } });
      toast(`Removed ${g.title} from your wishlist`, "success");
    } catch (e) {
      setItems(initial);
      toast((e as Error).message, "error");
    }
  };
  const move = async (index: number, dir: -1 | 1) => {
    const next = [...items];
    const j = index + dir;
    if (j < 0 || j >= next.length) return;
    [next[index], next[j]] = [next[j], next[index]];
    setItems(next);
    await api("/api/wishlist/order", { method: "PUT", body: { gameIds: next.map((n) => n.id) } }).catch((e) => toast(e.message, "error"));
  };

  if (!items.length) {
    return (
      <EmptyState title="Your wishlist is empty" action={<Link href="/" className="gd-btn gd-btn-blue">Browse the store</Link>}>
        Use “Add to Wishlist” on any game page to save it here.
      </EmptyState>
    );
  }

  const newlyPlayable = items.filter((i) => i.playable && !i.awaitingPlayable).length;
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-3 rounded-[2px] bg-black/20 p-3 text-[13px]">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name" aria-label="Search your wishlist" className="gd-input max-w-[220px] py-1.5" />
        <label className="flex items-center gap-1.5 text-gd-muted">
          Sort by
          <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} className="rounded-[2px] border border-[#2a3542] bg-[#1b2838] px-2 py-1 text-white">
            <option value="position">Your rank</option>
            <option value="added">Date added</option>
            <option value="title">Name</option>
            <option value="rating">Review score</option>
          </select>
        </label>
        <label className="flex items-center gap-1.5 text-gd-muted">
          Genre
          <select value={genre} onChange={(e) => setGenre(e.target.value)} className="rounded-[2px] border border-[#2a3542] bg-[#1b2838] px-2 py-1 text-white">
            <option value="">All genres</option>
            {genres.map((g) => <option key={g.slug} value={g.slug}>{g.name}</option>)}
          </select>
        </label>
        <span className="ml-auto flex items-center gap-1.5 text-[12px] text-gd-dim"><Bell className="h-3.5 w-3.5" /> You&apos;ll be notified when a wishlisted game becomes playable or updates ({newlyPlayable} playable now).</span>
      </div>
      <ol className="flex flex-col gap-2">
        {visible.map((g) => {
          const index = items.findIndex((i) => i.id === g.id);
          return (
            <li key={g.id} className="flex flex-col gap-3 rounded-[2px] bg-[#16202d] p-2 sm:flex-row sm:items-center">
              {sort === "position" && !genre && !q && (
                <div className="flex items-center gap-1 text-gd-dim sm:flex-col" aria-label={`Rank ${index + 1}`}>
                  <span className="w-6 text-center text-[13px]">{index + 1}</span>
                  <button onClick={() => move(index, -1)} disabled={index === 0} className="rounded-[2px] p-1 hover:bg-white/10 hover:text-white disabled:opacity-30" aria-label={`Move ${g.title} up`}><ArrowUp className="h-3.5 w-3.5" /></button>
                  <button onClick={() => move(index, 1)} disabled={index === items.length - 1} className="rounded-[2px] p-1 hover:bg-white/10 hover:text-white disabled:opacity-30" aria-label={`Move ${g.title} down`}><ArrowDown className="h-3.5 w-3.5" /></button>
                  <GripVertical className="hidden h-4 w-4 sm:block" aria-hidden />
                </div>
              )}
              <Link href={`/game/${g.slug}`} className="relative aspect-[460/215] w-full shrink-0 overflow-hidden rounded-[2px] sm:w-[292px]">
                <GameArt src={g.art.capsule} title={g.title} slug={g.slug} platform={g.platform} sizes="292px" />
              </Link>
              <div className="min-w-0 flex-1">
                <Link href={`/game/${g.slug}`} className="text-[18px] text-white hover:text-gd-link">{g.title}</Link>
                <div className="mt-1 grid grid-cols-[110px_1fr] gap-y-0.5 text-[12px]">
                  <span className="uppercase text-gd-dim">Reviews</span><ReviewBadge positive={g.positiveReviewCount} total={g.reviewCount} />
                  <span className="uppercase text-gd-dim">Updated</span><span className="text-[#c7d5e0]"><DateText date={g.lastUpdatedAt} fallback="—" /></span>
                  <span className="uppercase text-gd-dim">Added</span><span className="text-[#c7d5e0]"><DateText date={g.addedAt} /></span>
                </div>
                <div className="mt-2 flex flex-wrap gap-1">{g.tags.slice(0, 5).map((t) => <span key={t.slug} className="gd-tag">{t.name}</span>)}</div>
              </div>
              <div className="flex shrink-0 flex-row items-center gap-2 sm:flex-col sm:items-end">
                <PlatformBadge platform={g.platform} playable={g.playable} />
                {g.playable ? (
                  <Link href={`/play/${g.slug}`} className="gd-btn gd-btn-green"><Play className="h-4 w-4 fill-current" /> Play</Link>
                ) : (
                  <span className="rounded-[2px] bg-black/30 px-2 py-1 text-[11px] text-gd-muted">Waiting for a browser build</span>
                )}
                <button onClick={() => remove(g)} className="inline-flex items-center gap-1 text-[12px] text-gd-dim hover:text-white"><X className="h-3.5 w-3.5" /> Remove</button>
              </div>
            </li>
          );
        })}
      </ol>
      {!visible.length && <p className="mt-4 text-center text-[13px] text-gd-muted">No wishlisted games match these filters.</p>}
    </div>
  );
}
