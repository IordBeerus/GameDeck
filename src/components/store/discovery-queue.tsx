"use client";
import { ChevronRight, Heart, Library, Play, RefreshCw, SkipForward } from "lucide-react";
import Image from "@/components/ui/smart-image";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { GameArt } from "@/components/ui/game-art";
import { PlatformBadge } from "@/components/ui/platform-badge";
import { ReviewBadge } from "@/components/ui/review-badge";
import { Skeleton } from "@/components/ui/misc";
import { useToast, useViewer } from "@/components/providers";
import { api } from "@/lib/api";
import { cn } from "@/lib/format";
import type { Recommendation } from "@/server/modules/recommendations";

const SEEN = "gd_queue_seen";

export function DiscoveryQueue() {
  const viewer = useViewer();
  const toast = useToast();
  const [items, setItems] = useState<Recommendation[] | null>(null);
  const [index, setIndex] = useState(0);
  const [shot, setShot] = useState(0);

  const load = useCallback(async () => {
    setItems(null);
    setIndex(0);
    let seen: string[] = [];
    try {
      seen = viewer ? [] : JSON.parse(sessionStorage.getItem(SEEN) ?? "[]");
    } catch {}
    const res = await api<{ items: Recommendation[] }>(`/api/queue?seen=${seen.join(",")}`);
    setItems(res.items);
  }, [viewer]);

  useEffect(() => {
    void load();
  }, [load]);
  useEffect(() => {
    setShot(0);
  }, [index]);

  const g = items?.[index];
  const next = async () => {
    if (!g) return;
    if (viewer) await api("/api/queue/dismiss", { body: { gameId: g.id } }).catch(() => {});
    else {
      try {
        const seen: string[] = JSON.parse(sessionStorage.getItem(SEEN) ?? "[]");
        sessionStorage.setItem(SEEN, JSON.stringify([...seen, g.id]));
      } catch {}
    }
    setIndex((i) => i + 1);
  };
  const act = async (url: string, label: string) => {
    if (!viewer) return toast("Sign in to save games to your account.", "info");
    try {
      await api(url, { body: { gameId: g!.id } });
      toast(label, "success");
    } catch (e) {
      toast((e as Error).message, "error");
    }
  };

  return (
    <section aria-labelledby="queue-title">
      <div className="mb-4 flex items-end justify-between">
        <div>
          <h1 id="queue-title" className="font-[family-name:var(--font-display)] text-[26px] text-white">Your Discovery Queue</h1>
          <p className="text-[13px] text-gd-muted">{viewer ? "Picked from your library, wishlist, reviews and play history." : "Popular picks — sign in to personalize your queue."}</p>
        </div>
        {items && <span className="text-[13px] text-gd-muted">{Math.min(index + 1, items.length)} of {items.length}</span>}
      </div>
      {!items ? (
        <div className="grid gap-4 md:grid-cols-[2fr_1fr]">
          <Skeleton className="aspect-video w-full" />
          <div className="space-y-3"><Skeleton className="h-8 w-2/3" /><Skeleton className="h-24 w-full" /><Skeleton className="h-10 w-1/2" /></div>
        </div>
      ) : !g ? (
        <div className="gd-panel flex flex-col items-center gap-3 rounded-[2px] p-10 text-center">
          <h2 className="text-xl text-white">You&apos;ve reached the end of your queue</h2>
          <p className="max-w-md text-sm text-gd-muted">{items.length ? "Come back later for more, or start a new queue." : "There's nothing new to recommend right now — you've seen everything in the catalog!"}</p>
          <button onClick={() => { try { sessionStorage.removeItem(SEEN); } catch {} void load(); }} className="gd-btn gd-btn-blue">
            <RefreshCw className="h-4 w-4" /> Start another queue
          </button>
        </div>
      ) : (
        <div className="grid gap-4 rounded-[2px] bg-black/25 p-3 md:grid-cols-[2fr_1fr]">
          <div>
            <div className="relative aspect-video overflow-hidden rounded-[2px]">
              {g.art.screenshots.length ? (
                <Image src={g.art.screenshots[shot]?.url ?? g.art.screenshots[0].url} alt={`${g.title} screenshot`} fill sizes="800px" className={cn("object-cover", g.kind === "retro" && "gd-pixel")} priority />
              ) : (
                <GameArt src={g.art.capsule} title={g.title} slug={g.slug} platform={g.platform} variant="hero" />
              )}
            </div>
            {g.art.screenshots.length > 1 && (
              <div className="mt-2 flex gap-1.5 overflow-x-auto">
                {g.art.screenshots.map((s, i) => (
                  <button key={s.url} onClick={() => setShot(i)} aria-label={`Screenshot ${i + 1}`} className={cn("relative h-[54px] w-[96px] shrink-0 overflow-hidden rounded-[2px] border-2", i === shot ? "border-white" : "border-transparent opacity-70 hover:opacity-100")}>
                    <Image src={s.url} alt="" fill sizes="96px" className="object-cover" />
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="flex flex-col gap-3">
            <Link href={`/game/${g.slug}`} className="text-2xl text-white hover:text-gd-link">{g.title}</Link>
            <p className="text-[13px] leading-relaxed text-[#c6d4df]">{g.shortDescription}</p>
            <div className="text-[12px]"><span className="text-gd-dim">Reviews: </span><ReviewBadge positive={g.positiveReviewCount} total={g.reviewCount} /></div>
            <div className="text-[12px] text-gd-dim">Developer: <span className="text-gd-link">{g.developer}</span></div>
            <PlatformBadge platform={g.platform} playable={g.playable} />
            <div className="flex flex-wrap gap-1">{g.tags.map((t) => <span key={t.slug} className="gd-tag">{t.name}</span>)}</div>
            {g.reasons.length > 0 && (
              <ul className="rounded-[2px] bg-[#1b3a52]/60 p-2 text-[12px] text-[#a8cbe6]">
                {g.reasons.map((r) => <li key={r}>• {r}</li>)}
              </ul>
            )}
            <div className="mt-auto flex flex-wrap gap-2">
              {g.playable && <Link href={`/play/${g.slug}`} className="gd-btn gd-btn-green"><Play className="h-4 w-4 fill-current" /> Play</Link>}
              <button onClick={() => act("/api/library", "Added to your library")} className="gd-btn gd-btn-soft"><Library className="h-4 w-4" /> Add to Library</button>
              <button onClick={() => act("/api/wishlist", "Added to your wishlist")} className="gd-btn gd-btn-soft"><Heart className="h-4 w-4" /> Wishlist</button>
            </div>
            <div className="flex gap-2 border-t border-white/10 pt-3">
              <button onClick={next} className="gd-btn gd-btn-blue flex-1">
                Next in queue <ChevronRight className="h-4 w-4" />
              </button>
              <button onClick={next} className="gd-btn gd-btn-dark" title="Not interested — skip">
                <SkipForward className="h-4 w-4" /> Skip
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
