import { Gamepad2, Heart, Layers, Plus, Shuffle } from "lucide-react";
import { useMemo } from "react";
import { FeaturedCarousel, GameCard, PlaytimeLine, Shelf } from "../components/cards";
import { BUILT_IN_COUNT, BY_SLUG, facets, featured, GAMES, userGames, type Game } from "../data";
import { recommend } from "../recommend";
import { getState, useStore } from "../store";
import { Link, Page, SectionHeading, timeAgo } from "../ui";

export function StorePage() {
  const library = useStore((s) => s.library);
  const wishlist = useStore((s) => s.wishlist);
  const viewed = useStore((s) => s.recentlyViewed);
  const reviews = useStore((s) => s.reviews);
  const notInterested = useStore((s) => s.notInterested);
  const top = useMemo(() => featured().slice(0, 8), []);
  const recs = useMemo(() => recommend(getState(), 10), [library, wishlist, reviews, viewed, notInterested]);
  const continuePlaying = useMemo(
    () =>
      Object.entries(library)
        .filter(([, e]) => e.lastPlayedAt && !e.hidden)
        .sort((a, b) => (b[1].lastPlayedAt ?? "").localeCompare(a[1].lastPlayedAt ?? ""))
        .map(([slug]) => BY_SLUG.get(slug))
        .filter((g): g is Game => !!g?.playable)
        .slice(0, 10),
    [library],
  );
  const recent = viewed.map((s) => BY_SLUG.get(s)).filter((g): g is Game => !!g);
  const html5 = GAMES.filter((g) => g.kind === "html5");
  const retro = GAMES.filter((g) => g.kind === "retro");
  const mine = userGames();
  const updated = [...GAMES].filter((g) => g.repo.pushedAt && !g.userAdded).sort((a, b) => (b.repo.pushedAt ?? "").localeCompare(a.repo.pushedAt ?? "")).slice(0, 10);
  const { genres } = useMemo(facets, []);
  const hasHistory = Object.keys(library).length + Object.keys(wishlist).length + viewed.length > 0;

  return (
    <Page className="space-y-10">
      <div>
        <SectionHeading title="Featured & recommended" />
        <FeaturedCarousel games={top} />
      </div>

      {continuePlaying.length > 0 && (
        <section>
          <SectionHeading title="Continue playing" action={<Link to="/library" className="gd-btn gd-btn-dark min-h-[26px] text-[12px]">Library</Link>} />
          <Shelf
            games={continuePlaying}
            render={(g, i) => (
              <GameCard
                game={g}
                previewSide={i > 1 ? "left" : "right"}
                footer={
                  <span className="flex items-center justify-between gap-2">
                    <PlaytimeLine slug={g.slug} />
                    <span className="text-[11px] text-gd-dim">{timeAgo(library[g.slug]?.lastPlayedAt)}</span>
                  </span>
                }
              />
            )}
          />
        </section>
      )}

      {mine.length > 0 && (
        <section>
          <SectionHeading
            title="Games you added"
            action={
              <span className="flex gap-1.5">
                <Link to="/browse?f=added" className="gd-btn gd-btn-dark min-h-[26px] text-[12px]">See all</Link>
                <Link to="/add" className="gd-btn gd-btn-dark min-h-[26px] text-[12px]"><Plus className="h-3.5 w-3.5" /> Add</Link>
              </span>
            }
          />
          <Shelf games={[...mine].reverse()} />
        </section>
      )}

      <section>
        <SectionHeading title={hasHistory ? "Recommended for you" : "Start here"} />
        {!hasHistory && <p className="-mt-1 mb-3 text-[13px] text-gd-muted">Play, wishlist or review a few games and GameDeck will suggest similar ones. Suggestions use only what you do in this browser.</p>}
        <Shelf
          games={recs.map((r) => r.game)}
          render={(g, i) => <GameCard game={g} previewSide={i > 1 ? "left" : "right"} footer={<span className="truncate text-[11px] text-gd-muted">{recs.find((r) => r.game.slug === g.slug)?.reason}</span>} />}
        />
      </section>

      <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Link to="/queue" className="group flex items-center gap-4 rounded-[2px] bg-gradient-to-r from-[#2a5a7a] to-[#1a3247] p-4 hover:brightness-110">
          <Shuffle className="h-9 w-9 text-[#9ed8ff]" aria-hidden />
          <span>
            <span className="block text-[16px] text-white">Discovery queue</span>
            <span className="block text-[12px] text-gd-text">Look through games you haven't tried, one at a time.</span>
          </span>
        </Link>
        <Link to="/wishlist" className="group flex items-center gap-4 rounded-[2px] bg-gradient-to-r from-[#4b2f63] to-[#24193a] p-4 hover:brightness-110">
          <Heart className="h-9 w-9 text-[#e5ccff]" aria-hidden />
          <span>
            <span className="block text-[16px] text-white">Your wishlist</span>
            <span className="block text-[12px] text-gd-text">{Object.keys(wishlist).length ? `${Object.keys(wishlist).length} saved for later` : "Save games for later."}</span>
          </span>
        </Link>
        <Link to="/library" className="group flex items-center gap-4 rounded-[2px] bg-gradient-to-r from-[#3f5a1f] to-[#20301a] p-4 hover:brightness-110">
          <Layers className="h-9 w-9 text-[#d2efa9]" aria-hidden />
          <span>
            <span className="block text-[16px] text-white">Your library</span>
            <span className="block text-[12px] text-gd-text">{Object.keys(library).length ? `${Object.keys(library).length} games` : "Games you play are added automatically."}</span>
          </span>
        </Link>
        <Link to="/add" className="group flex items-center gap-4 rounded-[2px] bg-gradient-to-r from-[#5a4a1f] to-[#30281a] p-4 hover:brightness-110">
          <Plus className="h-9 w-9 text-[#f3e0a9]" aria-hidden />
          <span>
            <span className="block text-[16px] text-white">Add a game</span>
            <span className="block text-[12px] text-gd-text">From your computer or a GitHub link: HTML5, Unity WebGL, NES and Game Boy games.</span>
          </span>
        </Link>
      </section>

      <section>
        <SectionHeading title="Retro: NES and Game Boy homebrew" action={<Link to="/browse?platform=retro" className="gd-btn gd-btn-dark min-h-[26px] text-[12px]">See all</Link>} />
        <Shelf games={retro} />
      </section>

      <section>
        <SectionHeading title="HTML5 games" action={<Link to="/browse?platform=html5" className="gd-btn gd-btn-dark min-h-[26px] text-[12px]">See all</Link>} />
        <Shelf games={html5} />
      </section>

      <section>
        <SectionHeading title="Browse by genre" />
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4">
          {genres.map((g, i) => (
            <Link
              key={g.ref.slug}
              to={`/browse?genre=${g.ref.slug}`}
              className="flex h-[72px] items-end justify-between rounded-[2px] p-3 text-white hover:brightness-125"
              style={{ background: `linear-gradient(135deg, hsl(${(i * 47) % 360},45%,32%), hsl(${(i * 47 + 40) % 360},50%,14%))` }}
            >
              <span className="font-[family-name:var(--font-display)] text-[15px] uppercase tracking-wider">{g.ref.name}</span>
              <span className="text-[11px] text-white/70">{g.count}</span>
            </Link>
          ))}
        </div>
      </section>

      <section>
        <SectionHeading title="Recently updated on GitHub" />
        <p className="-mt-1 mb-3 text-[12px] text-gd-dim">By the date of the last push to each repository, as recorded when this file was built.</p>
        <Shelf games={updated} render={(g, i) => <GameCard game={g} previewSide={i > 1 ? "left" : "right"} footer={<span className="text-[11px] text-gd-muted">Updated {timeAgo(g.repo.pushedAt)}</span>} />} />
      </section>

      {recent.length > 0 && (
        <section>
          <SectionHeading title="Recently viewed" />
          <Shelf games={recent} />
        </section>
      )}

      <section className="flex flex-col items-center gap-2 rounded-[2px] bg-black/20 py-8 text-center">
        <Gamepad2 className="h-8 w-8 text-gd-dim" aria-hidden />
        <p className="text-[15px] text-white">
          {BUILT_IN_COUNT} open-source games in this file, {GAMES.filter((g) => g.playable && !g.userAdded).length} playable offline
          {mine.length > 0 && `, plus ${mine.length} you added`}
        </p>
        <span className="mt-1 flex flex-wrap justify-center gap-2">
          <Link to="/browse" className="gd-btn gd-btn-blue">Browse everything</Link>
          <Link to="/add" className="gd-btn gd-btn-dark">Add a game</Link>
        </span>
      </section>
    </Page>
  );
}
