"use client";
import { ChevronLeft, ChevronRight, Play } from "lucide-react";
import { DateText, TimeAgo } from "@/components/ui/time";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Image from "@/components/ui/smart-image";
import { GameArt } from "@/components/ui/game-art";
import { PlatformBadge } from "@/components/ui/platform-badge";
import { ReviewBadge } from "@/components/ui/review-badge";
import { useSettings, useT } from "@/components/providers";
import { cn, formatDate, formatNumber } from "@/lib/format";
import type { GameCardData } from "@/server/modules/catalog/queries";

/* ───────────── Hover preview (Steam-style floating panel) ───────────── */

function HoverPreview({ game, anchor }: { game: GameCardData; anchor: DOMRect }) {
  const [i, setI] = useState(0);
  const shots = game.art.screenshots;
  useEffect(() => {
    if (shots.length < 2) return;
    const id = setInterval(() => setI((x) => (x + 1) % shots.length), 1300);
    return () => clearInterval(id);
  }, [shots.length]);
  const width = 310;
  const spaceRight = window.innerWidth - anchor.right;
  const left = spaceRight > width + 16 ? anchor.right + 8 : Math.max(8, anchor.left - width - 8);
  const top = Math.min(Math.max(8, anchor.top - 10), window.innerHeight - 380);
  return createPortal(
    <div
      role="tooltip"
      className="pointer-events-none fixed z-[85] w-[310px] rounded-[3px] p-3 text-[12px] text-[#3c3d3e] shadow-[0_0_14px_rgba(0,0,0,.65)]"
      style={{ left, top, background: "linear-gradient(to bottom, #e3eaef 5%, #c7d5e0 95%)" }}
    >
      <div className="truncate text-[15px] font-bold text-[#222d3d]">{game.title}</div>
      <div className="mb-2 text-[11px] text-[#5f6b76]">
        {game.lastUpdatedAt ? <>Updated <DateText date={game.lastUpdatedAt} /></> : "Update date unavailable"} · by {game.developer}
      </div>
      <div className="relative mb-2 aspect-video overflow-hidden rounded-[2px] bg-black">
        {shots.length ? (
          shots.map((s, idx) => (
            <Image key={s.url} src={s.url} alt="" fill sizes="290px" className={cn("object-cover transition-opacity duration-500", idx === i ? "opacity-100" : "opacity-0", game.kind === "retro" && "gd-pixel")} />
          ))
        ) : (
          <div className="flex h-full items-center justify-center text-[11px] text-white/60">No screenshots available</div>
        )}
      </div>
      <p className="mb-2 line-clamp-3 text-[12px] leading-snug text-[#3c3d3e]">{game.shortDescription}</p>
      <div className="mb-1 rounded-[2px] bg-[#9daebd]/40 px-2 py-1 text-[11px]">
        <div className="text-[#4c6c8c]">Overall user reviews:</div>
        <ReviewBadge positive={game.positiveReviewCount} total={game.reviewCount} className="font-bold [&_.text-gd-pos]:text-[#2a75b0] [&_.text-gd-muted]:text-[#5f6b76]" />
      </div>
      <div className="mt-1.5 text-[11px] text-[#4c6c8c]">User tags:</div>
      <div className="mt-1 flex flex-wrap gap-1">
        {game.tags.slice(0, 5).map((t) => (
          <span key={t.slug} className="rounded-[2px] bg-[#96a3ae] px-1.5 py-0.5 text-[11px] text-[#e3eaef]">
            {t.name}
          </span>
        ))}
      </div>
    </div>,
    document.body,
  );
}

function useHoverPreview(enabled: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onEnter = (e: React.PointerEvent) => {
    if (!enabled || e.pointerType !== "mouse" || window.innerWidth < 900) return;
    timer.current = setTimeout(() => ref.current && setRect(ref.current.getBoundingClientRect()), 380);
  };
  const onLeave = () => {
    if (timer.current) clearTimeout(timer.current);
    setRect(null);
  };
  useEffect(() => {
    if (!rect) return;
    const close = () => setRect(null);
    window.addEventListener("scroll", close, { passive: true, capture: true });
    return () => window.removeEventListener("scroll", close, { capture: true } as EventListenerOptions);
  }, [rect]);
  return { ref, rect, onEnter, onLeave };
}

/* ───────────── Capsule card ───────────── */

export function GameCard({ game, priority, className, size = "md" }: { game: GameCardData; priority?: boolean; className?: string; size?: "sm" | "md" }) {
  const { settings } = useSettings();
  const t = useT();
  const { ref, rect, onEnter, onLeave } = useHoverPreview(settings.hoverPreviews);
  return (
    <div ref={ref} onPointerEnter={onEnter} onPointerLeave={onLeave} className={cn("group relative flex flex-col overflow-hidden rounded-[2px] bg-[#16202d] gd-card-hover", className)}>
      <Link href={`/game/${game.slug}`} className="block" aria-label={`${game.title} — view details`}>
        <div className="relative aspect-[460/215] w-full">
          <GameArt src={game.art.capsule} title={game.title} slug={game.slug} platform={game.platform} priority={priority} sizes={size === "sm" ? "200px" : "(max-width: 640px) 80vw, 300px"} />
          {game.kind === "retro" && <span className="absolute left-1.5 top-1.5 rounded-[2px] bg-black/60 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#f0c040]">Retro</span>}
        </div>
      </Link>
      <div className="flex flex-1 flex-col gap-1 p-2.5">
        <Link href={`/game/${game.slug}`} className="truncate text-[14px] text-white hover:text-gd-link">
          {game.title}
        </Link>
        <div className="truncate text-[11px] text-gd-muted">{game.developer}</div>
        <div className="flex flex-wrap gap-1">
          {game.tags.slice(0, size === "sm" ? 2 : 3).map((tg) => (
            <span key={tg.slug} className="gd-tag h-[17px] text-[10px]">
              {tg.name}
            </span>
          ))}
        </div>
        <div className="mt-auto flex items-center justify-between gap-2 pt-1.5 text-[11px]">
          <ReviewBadge positive={game.positiveReviewCount} total={game.reviewCount} showCount={false} className="truncate" />
          {game.stars !== null && <span className="shrink-0 text-gd-dim" title={`${game.stars.toLocaleString()} GitHub stars`}>★ {formatNumber(game.stars)}</span>}
        </div>
        <div className="flex items-center justify-between gap-2 border-t border-white/5 pt-2">
          <PlatformBadge platform={game.platform} playable={game.playable} />
          {game.playable ? (
            <Link href={`/play/${game.slug}`} className="gd-btn gd-btn-green min-h-[26px] px-2.5 text-[12px]" aria-label={`Play ${game.title} in your browser`}>
              <Play className="h-3 w-3 fill-current" /> {t("play")}
            </Link>
          ) : (
            <Link href={`/game/${game.slug}`} className="gd-btn gd-btn-dark min-h-[26px] px-2.5 text-[12px]" title={t("noBrowserBuild")}>
              Details
            </Link>
          )}
        </div>
      </div>
      {rect && <HoverPreview game={game} anchor={rect} />}
    </div>
  );
}

/* ───────────── Horizontal carousel row ───────────── */

export function CapsuleRow({ games, label }: { games: GameCardData[]; label: string }) {
  const scroller = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ start: true, end: false });
  const update = () => {
    const el = scroller.current;
    if (!el) return;
    setEdges({ start: el.scrollLeft < 8, end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 8 });
  };
  useEffect(update, [games.length]);
  const scrollBy = (dir: number) => scroller.current?.scrollBy({ left: dir * scroller.current.clientWidth * 0.9, behavior: "smooth" });
  return (
    <div className="relative" role="region" aria-roledescription="carousel" aria-label={label}>
      <div ref={scroller} onScroll={update} className="gd-no-scrollbar -mx-1 flex snap-x snap-mandatory gap-3 overflow-x-auto scroll-smooth px-1 pb-2">
        {games.map((g, i) => (
          <div key={g.id} className="w-[72%] shrink-0 snap-start xs:w-[46%] sm:w-[31%] lg:w-[calc(25%-9px)]">
            <GameCard game={g} priority={i < 2} />
          </div>
        ))}
      </div>
      {!edges.start && (
        <button onClick={() => scrollBy(-1)} className="absolute -left-4 top-[30%] hidden h-[80px] w-9 items-center justify-center rounded-[2px] bg-gradient-to-r from-black/70 to-black/20 text-white hover:from-[#1a9fff]/60 md:flex" aria-label="Scroll left">
          <ChevronLeft className="h-7 w-7" />
        </button>
      )}
      {!edges.end && games.length > 4 && (
        <button onClick={() => scrollBy(1)} className="absolute -right-4 top-[30%] hidden h-[80px] w-9 items-center justify-center rounded-[2px] bg-gradient-to-l from-black/70 to-black/20 text-white hover:from-[#1a9fff]/60 md:flex" aria-label="Scroll right">
          <ChevronRight className="h-7 w-7" />
        </button>
      )}
    </div>
  );
}

/* ───────────── Dense list row (search / browse) ───────────── */

export function GameRow({ game, extra }: { game: GameCardData; extra?: React.ReactNode }) {
  const { settings } = useSettings();
  const { ref, rect, onEnter, onLeave } = useHoverPreview(settings.hoverPreviews);
  return (
    <div ref={ref} onPointerEnter={onEnter} onPointerLeave={onLeave} className="group flex items-stretch gap-3 rounded-[2px] bg-[#16202d]/90 transition-colors hover:bg-[#2a3f5a]/70">
      <Link href={`/game/${game.slug}`} className="relative aspect-[460/215] w-[120px] shrink-0 overflow-hidden sm:w-[184px]" tabIndex={-1} aria-hidden>
        <GameArt src={game.art.capsule} title={game.title} slug={game.slug} platform={game.platform} sizes="184px" />
      </Link>
      <div className="flex min-w-0 flex-1 flex-col justify-center gap-1 py-1.5 pr-2">
        <Link href={`/game/${game.slug}`} className="truncate text-[15px] text-[#c7d5e0] group-hover:text-white">
          {game.title}
        </Link>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-gd-muted">
          <PlatformBadge platform={game.platform} playable={game.playable} />
          <span className="truncate">{game.developer}</span>
          <span className="hidden sm:inline">{game.genres.map((g) => g.name).join(", ")}</span>
        </div>
        <div className="hidden flex-wrap gap-1 md:flex">
          {game.tags.slice(0, 4).map((t) => (
            <span key={t.slug} className="gd-tag h-[17px] text-[10px]">
              {t.name}
            </span>
          ))}
        </div>
      </div>
      <div className="hidden w-[150px] shrink-0 flex-col items-end justify-center gap-1 pr-3 text-right text-[11px] md:flex">
        <ReviewBadge positive={game.positiveReviewCount} total={game.reviewCount} />
        <span className="text-gd-dim">{game.lastUpdatedAt ? <>Updated <DateText date={game.lastUpdatedAt} opts={{ month: "short", year: "numeric" }} /></> : ""}</span>
      </div>
      <div className="flex w-[92px] shrink-0 items-center justify-end pr-3">
        {extra ??
          (game.playable ? (
            <Link href={`/play/${game.slug}`} className="gd-btn gd-btn-green min-h-[28px] px-3 text-[12px]" aria-label={`Play ${game.title}`}>
              <Play className="h-3 w-3 fill-current" /> Play
            </Link>
          ) : (
            <span className="text-right text-[11px] leading-tight text-gd-dim">No browser build</span>
          ))}
      </div>
      {rect && <HoverPreview game={game} anchor={rect} />}
    </div>
  );
}
