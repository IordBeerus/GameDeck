import { Check, ChevronLeft, ChevronRight, Heart, Play } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { imageUrl, PLATFORM_LABEL, type Game } from "../data";
import { actions, useStore } from "../store";
import { cn, formatDuration, GameArt, Link, navigate, PlatformBadge, useToast } from "../ui";

export function StatusBadges({ game }: { game: Game }) {
  const inLib = useStore((s) => !!s.library[game.slug]);
  const wished = useStore((s) => !!s.wishlist[game.slug]);
  if (!inLib && !wished && game.playable) return null;
  return (
    <span className="flex flex-wrap gap-1">
      {inLib && <span className="rounded-[2px] bg-[#4c6b22] px-1.5 text-[10px] uppercase leading-[16px] text-[#d2efa9]">In library</span>}
      {!inLib && wished && <span className="rounded-[2px] bg-[#2f4f6b] px-1.5 text-[10px] uppercase leading-[16px] text-[#bfe6ff]">On wishlist</span>}
      {!game.playable && <span className="rounded-[2px] bg-black/50 px-1.5 text-[10px] uppercase leading-[16px] text-gd-muted">Not playable here</span>}
    </span>
  );
}

/** Hover preview with screenshots, description and tags (desktop pointers only). */
function useHoverPreview() {
  const hoverOk = useStore((s) => s.settings.hoverPreviews);
  const [show, setShow] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  const can = hoverOk && typeof window !== "undefined" && window.matchMedia?.("(hover: hover) and (pointer: fine)").matches;
  return {
    show: can && show,
    bind: can
      ? {
          onMouseEnter: () => (timer.current = window.setTimeout(() => setShow(true), 350)),
          onMouseLeave: () => {
            window.clearTimeout(timer.current);
            setShow(false);
          },
        }
      : {},
  };
}

function HoverPreview({ game, side }: { game: Game; side: "left" | "right" }) {
  const [i, setI] = useState(0);
  useEffect(() => {
    if (game.screenshots.length < 2) return;
    const t = window.setInterval(() => setI((x) => (x + 1) % game.screenshots.length), 1400);
    return () => window.clearInterval(t);
  }, [game.screenshots.length]);
  const shot = game.screenshots[i];
  return (
    <div className={cn("pointer-events-none absolute top-0 z-30 w-[300px] bg-gradient-to-b from-[#e3eaef] to-[#c7d5e0] p-3 text-[#30455a] shadow-[0_0_12px_rgba(0,0,0,.8)]", side === "right" ? "left-[calc(100%+8px)]" : "right-[calc(100%+8px)]")} aria-hidden>
      <p className="text-[15px] font-bold leading-tight text-[#222d3d]">{game.title}</p>
      <p className="mb-2 text-[11px]">{PLATFORM_LABEL[game.platform]} · {game.developer}</p>
      {shot && <img src={imageUrl(shot.id) ?? ""} alt="" className={cn("mb-2 aspect-video w-full object-cover", game.platform !== "web" && "gd-pixel")} />}
      <p className="mb-2 line-clamp-4 text-[12px] leading-snug">{game.shortDescription}</p>
      <div className="flex flex-wrap gap-1">
        {game.tags.slice(0, 5).map((t) => (
          <span key={t.slug} className="rounded-[2px] bg-[#96a3ae] px-1.5 text-[10px] leading-[17px] text-[#e3eaef]">{t.name}</span>
        ))}
      </div>
      {!game.playable && <p className="mt-2 text-[11px] italic">Not playable in this file.</p>}
    </div>
  );
}

/** Capsule card used on shelves and grids. */
export function GameCard({ game, footer, previewSide = "right", className }: { game: Game; footer?: ReactNode; previewSide?: "left" | "right"; className?: string }) {
  const { show, bind } = useHoverPreview();
  return (
    <div className={cn("relative", className)} {...bind}>
      <Link to={`/game/${game.slug}`} className="gd-card-hover block bg-[#16202d]" aria-label={`${game.title}, ${PLATFORM_LABEL[game.platform]}`}>
        <div className="aspect-[460/215] w-full">
          <GameArt game={game} />
        </div>
        <div className="flex min-h-[54px] flex-col gap-1 px-2.5 py-2">
          <div className="flex items-center gap-2">
            <span className="truncate text-[14px] text-white">{game.title}</span>
            <PlatformBadge platform={game.platform} className="ml-auto shrink-0" />
          </div>
          {footer ?? <StatusBadges game={game} />}
        </div>
      </Link>
      {show && <HoverPreview game={game} side={previewSide} />}
    </div>
  );
}

/** Horizontal scrolling shelf. */
export function Shelf({ games, render }: { games: Game[]; render?: (g: Game, i: number) => ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [edge, setEdge] = useState({ start: true, end: false });
  const update = () => {
    const el = ref.current;
    if (!el) return;
    setEdge({ start: el.scrollLeft < 8, end: el.scrollLeft + el.clientWidth > el.scrollWidth - 8 });
  };
  useEffect(() => {
    update();
  }, [games.length]);
  const scroll = (dir: number) => ref.current?.scrollBy({ left: dir * ref.current.clientWidth * 0.9, behavior: "smooth" });
  return (
    <div className="relative">
      <div ref={ref} onScroll={update} className="gd-no-scrollbar -mx-1 flex snap-x gap-3 overflow-x-auto px-1 pb-1">
        {games.map((g, i) => (
          <div key={g.slug} className="w-[230px] shrink-0 snap-start sm:w-[250px]">
            {render ? render(g, i) : <GameCard game={g} previewSide={i > 1 ? "left" : "right"} />}
          </div>
        ))}
      </div>
      {!edge.start && (
        <button onClick={() => scroll(-1)} className="absolute -left-3 top-[30%] hidden h-14 w-8 items-center justify-center bg-black/60 text-white hover:bg-black/80 md:flex" aria-label="Scroll left">
          <ChevronLeft className="h-6 w-6" />
        </button>
      )}
      {!edge.end && games.length > 3 && (
        <button onClick={() => scroll(1)} className="absolute -right-3 top-[30%] hidden h-14 w-8 items-center justify-center bg-black/60 text-white hover:bg-black/80 md:flex" aria-label="Scroll right">
          <ChevronRight className="h-6 w-6" />
        </button>
      )}
    </div>
  );
}

/** Wide list row (browse results, wishlist). */
export function GameRow({ game, right, extra }: { game: Game; right?: ReactNode; extra?: ReactNode }) {
  return (
    <div className="flex items-stretch gap-3 bg-[#16202d]/80 p-2 hover:bg-[#1f2c3d]">
      <Link to={`/game/${game.slug}`} className="block h-[69px] w-[148px] shrink-0 overflow-hidden sm:h-[80px] sm:w-[172px]">
        <GameArt game={game} size="sm" />
      </Link>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <Link to={`/game/${game.slug}`} className="truncate text-[15px] text-white hover:text-gd-link">{game.title}</Link>
          <PlatformBadge platform={game.platform} />
          <StatusBadges game={game} />
        </div>
        <p className="mt-0.5 line-clamp-2 text-[12px] text-gd-muted">{game.shortDescription}</p>
        <div className="mt-1 hidden flex-wrap gap-1 sm:flex">
          {game.tags.slice(0, 4).map((t) => (
            <Link key={t.slug} to={`/browse?tag=${t.slug}`} className="gd-tag">{t.name}</Link>
          ))}
        </div>
        {extra}
      </div>
      {right && <div className="flex shrink-0 flex-col items-end justify-center gap-1.5">{right}</div>}
    </div>
  );
}

export function PlayButton({ game, size = "md", label }: { game: Game; size?: "md" | "lg"; label?: string }) {
  if (!game.playable) {
    return (
      <span className={cn("gd-btn gd-btn-dark", size === "lg" && "gd-btn-lg")} aria-disabled="true" title={game.unplayableReason ?? undefined}>
        Not playable here
      </span>
    );
  }
  return (
    <button className={cn("gd-btn gd-btn-green", size === "lg" && "gd-btn-lg")} onClick={() => navigate(`/play/${game.slug}`)}>
      <Play className="h-4 w-4 fill-current" aria-hidden /> {label ?? "Play"}
    </button>
  );
}

export function WishlistButton({ game, compact }: { game: Game; compact?: boolean }) {
  const wished = useStore((s) => !!s.wishlist[game.slug]);
  const owned = useStore((s) => !!s.library[game.slug]);
  const toast = useToast();
  if (owned && !wished) return null;
  return (
    <button
      className={cn("gd-btn", wished ? "gd-btn-soft" : "gd-btn-dark")}
      aria-pressed={wished}
      onClick={() => {
        const added = actions.toggleWishlist(game.slug);
        toast(added ? `Added ${game.title} to your wishlist` : `Removed ${game.title} from your wishlist`);
      }}
    >
      {wished ? <Check className="h-4 w-4" aria-hidden /> : <Heart className="h-4 w-4" aria-hidden />}
      {!compact && (wished ? "On Wishlist" : "Add to Wishlist")}
    </button>
  );
}

export function LibraryButton({ game }: { game: Game }) {
  const owned = useStore((s) => !!s.library[game.slug]);
  const toast = useToast();
  if (owned) {
    return (
      <Link to={`/library?game=${game.slug}`} className="gd-btn gd-btn-soft">
        <Check className="h-4 w-4" aria-hidden /> In Library
      </Link>
    );
  }
  return (
    <button
      className="gd-btn gd-btn-dark"
      onClick={() => {
        actions.addToLibrary(game.slug);
        toast(`Added ${game.title} to your library`);
      }}
    >
      Add to Library
    </button>
  );
}

export function PlaytimeLine({ slug }: { slug: string }) {
  const e = useStore((s) => s.library[slug]);
  if (!e) return null;
  return <span className="text-[11px] text-gd-muted">{e.playSeconds > 0 ? `${formatDuration(e.playSeconds)} played` : "Not played yet"}</span>;
}

/** Big featured carousel at the top of the store. */
export function FeaturedCarousel({ games }: { games: Game[] }) {
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  const motionOff = useStore((s) => s.settings.motion === "reduce");
  const [hoverShot, setHoverShot] = useState<string | null>(null);
  useEffect(() => setHoverShot(null), [i]);
  useEffect(() => {
    if (paused || motionOff || games.length < 2) return;
    const t = window.setInterval(() => setI((x) => (x + 1) % games.length), 7000);
    return () => window.clearInterval(t);
  }, [paused, motionOff, games.length]);
  if (!games.length) return null;
  const g = games[i % games.length];
  const shots = g.screenshots.slice(0, 4);
  return (
    <section aria-roledescription="carousel" aria-label="Featured games" onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)} onFocus={() => setPaused(true)}>
      <div className="relative">
        <Link to={`/game/${g.slug}`} className="grid grid-cols-1 overflow-hidden bg-black shadow-[0_0_7px_rgba(0,0,0,.5)] md:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]" aria-label={`${g.title}: ${g.shortDescription}`}>
          <div className="aspect-[16/9] md:aspect-auto md:h-[353px]">
            <GameArt game={g} src={hoverShot ?? imageUrl(g.screenshots[0]?.id)} size="lg" />
          </div>
          <div className="flex flex-col bg-gradient-to-r from-[#0f1922] to-[#182634] p-4">
            <h3 className="text-[22px] leading-tight text-white md:text-[26px]">{g.title}</h3>
            <p className="mt-1 text-[12px] text-gd-muted">{PLATFORM_LABEL[g.platform]} · {g.developer}</p>
            {shots.length > 1 && (
              <div className="mt-3 hidden grid-cols-2 gap-1.5 md:grid">
                {shots.slice(0, 4).map((s) => (
                  <img key={s.id} src={imageUrl(s.id) ?? ""} alt="" className={cn("aspect-video w-full object-cover opacity-80 hover:opacity-100", g.platform !== "web" && "gd-pixel")} onMouseEnter={() => setHoverShot(imageUrl(s.id))} onMouseLeave={() => setHoverShot(null)} />
                ))}
              </div>
            )}
            <p className="mt-3 line-clamp-3 text-[13px] text-gd-text md:mt-auto">{g.shortDescription}</p>
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              {g.tags.slice(0, 4).map((t) => (
                <span key={t.slug} className="gd-tag">{t.name}</span>
              ))}
            </div>
            <div className="mt-3 flex items-center justify-between gap-2">
              <StatusBadges game={g} />
              <span className="text-[13px] text-[#beee11]">Free · open source</span>
            </div>
          </div>
        </Link>
        <button onClick={() => setI((i - 1 + games.length) % games.length)} className="absolute left-0 top-1/2 hidden h-24 w-10 -translate-x-full -translate-y-1/2 items-center justify-center text-white/70 hover:text-white lg:flex" aria-label="Previous featured game">
          <ChevronLeft className="h-9 w-9" />
        </button>
        <button onClick={() => setI((i + 1) % games.length)} className="absolute right-0 top-1/2 hidden h-24 w-10 -translate-y-1/2 translate-x-full items-center justify-center text-white/70 hover:text-white lg:flex" aria-label="Next featured game">
          <ChevronRight className="h-9 w-9" />
        </button>
      </div>
      <div className="mt-2.5 flex justify-center gap-1.5" role="tablist" aria-label="Choose featured game">
        {games.map((x, j) => (
          <button key={x.slug} role="tab" aria-selected={j === i} aria-label={x.title} onClick={() => setI(j)} className={cn("h-[9px] w-[15px] rounded-[2px]", j === i ? "bg-[#eee]/70" : "bg-[#eee]/20 hover:bg-[#eee]/40")} />
        ))}
      </div>
    </section>
  );
}
