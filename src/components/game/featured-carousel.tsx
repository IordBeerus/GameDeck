"use client";
import { ChevronLeft, ChevronRight, Play } from "lucide-react";
import Image from "@/components/ui/smart-image";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { GameArt } from "@/components/ui/game-art";
import { PlatformBadge } from "@/components/ui/platform-badge";
import { ReviewBadge } from "@/components/ui/review-badge";
import { useT } from "@/components/providers";
import { cn } from "@/lib/format";
import type { GameCardData } from "@/server/modules/catalog/queries";

/** Large Steam-style "Featured & Recommended" main capsule carousel. */
export function FeaturedCarousel({ games }: { games: GameCardData[] }) {
  const t = useT();
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [hoverShot, setHoverShot] = useState<string | null>(null);
  const count = games.length;
  const go = useCallback((d: number) => setIndex((i) => (i + d + count) % count), [count]);

  useEffect(() => {
    const reduce = document.documentElement.dataset.motion === "reduce" || (document.documentElement.dataset.motion === "system" && matchMedia("(prefers-reduced-motion: reduce)").matches);
    if (paused || count < 2 || reduce) return;
    const id = setInterval(() => go(1), 7000);
    return () => clearInterval(id);
  }, [paused, count, go]);

  useEffect(() => {
    setHoverShot(null);
  }, [index]);
  if (!count) return null;
  const g = games[index];
  const shots = g.art.screenshots.slice(0, 4);
  const hero = hoverShot ?? g.art.capsule;

  return (
    <section aria-roledescription="carousel" aria-label={t("featured")} onPointerEnter={() => setPaused(true)} onPointerLeave={() => setPaused(false)} onFocusCapture={() => setPaused(true)} className="relative">
      <h2 className="gd-section-title mb-2">{t("featured")}</h2>
      <div className="relative flex flex-col overflow-hidden rounded-[2px] shadow-[0_0_7px_rgba(0,0,0,.5)] md:h-[353px] md:flex-row" aria-live="polite">
        <Link href={`/game/${g.slug}`} className="relative block aspect-[16/9] md:aspect-auto md:h-full md:w-[66.5%]" aria-label={`${g.title} — view details`}>
          <GameArt key={hero ?? g.id} src={hero} title={g.title} slug={g.slug} platform={g.platform} priority sizes="(max-width: 768px) 100vw, 820px" variant="hero" />
        </Link>
        <div className="flex flex-col gap-2 p-3 md:w-[33.5%]" style={{ background: "linear-gradient(to right, #0f1922 0%, #142336 100%)" }}>
          <Link href={`/game/${g.slug}`} className="truncate text-[22px] leading-tight text-white hover:text-gd-link">
            {g.title}
          </Link>
          <div className="grid grid-cols-2 gap-1.5">
            {shots.length
              ? shots.map((s) => (
                  <button
                    key={s.url}
                    onPointerEnter={() => setHoverShot(s.url)}
                    onPointerLeave={() => setHoverShot(null)}
                    onFocus={() => setHoverShot(s.url)}
                    className="relative aspect-video overflow-hidden rounded-[2px] opacity-70 transition-opacity hover:opacity-100 focus:opacity-100"
                    aria-label={`Preview screenshot of ${g.title}`}
                  >
                    <Image src={s.url} alt="" fill sizes="150px" className={cn("object-cover", g.kind === "retro" && "gd-pixel")} />
                  </button>
                ))
              : <p className="col-span-2 text-xs text-gd-muted">No screenshots yet — artwork is captured once the build passes its launch test.</p>}
          </div>
          <p className="line-clamp-3 text-[13px] leading-snug text-[#c6d4df]">{g.shortDescription}</p>
          <div className="mt-auto flex flex-wrap gap-1">
            {g.tags.slice(0, 4).map((tg) => (
              <Link key={tg.slug} href={`/store/browse?tag=${tg.slug}`} className="gd-tag">
                {tg.name}
              </Link>
            ))}
          </div>
          <div className="flex items-center justify-between gap-2 text-[12px]">
            <div className="flex flex-col">
              <ReviewBadge positive={g.positiveReviewCount} total={g.reviewCount} />
              <PlatformBadge platform={g.platform} playable={g.playable} className="mt-1" />
            </div>
            {g.playable ? (
              <Link href={`/play/${g.slug}`} className="gd-btn gd-btn-green">
                <Play className="h-3.5 w-3.5 fill-current" /> {t("play")}
              </Link>
            ) : (
              <span className="rounded-[2px] bg-black/30 px-2 py-1 text-[11px] text-gd-muted">{t("noBrowserBuild")}</span>
            )}
          </div>
        </div>
      </div>
      <button onClick={() => go(-1)} className="absolute -left-12 top-[52%] hidden h-[108px] w-10 -translate-y-1/2 items-center justify-center rounded-[2px] bg-gradient-to-r from-black/40 to-transparent text-white/80 hover:from-[#1a9fff]/40 hover:text-white xl:flex" aria-label="Previous featured game">
        <ChevronLeft className="h-9 w-9" />
      </button>
      <button onClick={() => go(1)} className="absolute -right-12 top-[52%] hidden h-[108px] w-10 -translate-y-1/2 items-center justify-center rounded-[2px] bg-gradient-to-l from-black/40 to-transparent text-white/80 hover:from-[#1a9fff]/40 hover:text-white xl:flex" aria-label="Next featured game">
        <ChevronRight className="h-9 w-9" />
      </button>
      <div className="mt-2 flex justify-center gap-1.5" role="tablist" aria-label="Featured games">
        {games.map((x, i) => (
          <button
            key={x.id}
            role="tab"
            aria-selected={i === index}
            aria-label={x.title}
            onClick={() => setIndex(i)}
            className={cn("h-[9px] w-[15px] rounded-[2px] transition-colors", i === index ? "bg-[#ffffff]/45" : "bg-[#ffffff]/10 hover:bg-[#ffffff]/25")}
          />
        ))}
      </div>
    </section>
  );
}
