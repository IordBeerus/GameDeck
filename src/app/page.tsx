import { Gamepad2, Layers, Shuffle, Sparkles } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { CapsuleRow } from "@/components/game/game-card";
import { FeaturedCarousel } from "@/components/game/featured-carousel";
import { RecentlyViewed } from "@/components/game/recently-viewed";
import { StoreNav } from "@/components/nav/store-nav";
import { EmptyState, PageContainer, SectionHeading } from "@/components/ui/misc";
import { GameArt } from "@/components/ui/game-art";
import { translator } from "@/lib/i18n";
import { getStoreShelves } from "@/server/modules/catalog/queries";
import { recommend } from "@/server/modules/recommendations";
import { toClientSettings } from "@/server/modules/settings";
import { getViewer, getViewerSettings } from "@/server/session";

export const dynamic = "force-dynamic";

export default async function StoreHome() {
  const viewer = await getViewer();
  const settings = viewer ? toClientSettings(await getViewerSettings(viewer.id)) : null;
  const t = translator(settings?.language);
  const [shelves, recs] = await Promise.all([getStoreShelves(), recommend(viewer?.id ?? null, 12)]);
  const retroHero = shelves.retro.find((g) => g.playable && g.art.capsule) ?? shelves.retro[0];

  return (
    <div className="relative">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[520px] bg-[radial-gradient(ellipse_at_top,rgba(50,110,170,0.35),transparent_65%)]" aria-hidden />
      <Suspense>
        <StoreNav />
      </Suspense>
      <PageContainer className="relative">
        <div className="flex gap-6">
          {/* Steam-like left column */}
          <aside className="hidden w-[205px] shrink-0 flex-col gap-6 pt-8 lg:flex" aria-label="Store shortcuts">
            <RecentlyViewed title={t("recentlyViewed")} />
            <div>
              <h3 className="mb-1.5 text-[11px] uppercase tracking-wider text-[#8bc53f]">Recommended</h3>
              <ul className="flex flex-col gap-1 text-[13px]">
                <li><Link className="text-[#c7d5e0] hover:text-white" href="/store/queue">{t("discoveryQueue")}</Link></li>
                <li><Link className="text-[#c7d5e0] hover:text-white" href="/store/browse?sort=played">{t("mostPlayed")}</Link></li>
                <li><Link className="text-[#c7d5e0] hover:text-white" href="/store/browse?sort=rating">{t("topRated")}</Link></li>
                <li><Link className="text-[#c7d5e0] hover:text-white" href="/wishlist">{t("wishlist")}</Link></li>
              </ul>
            </div>
            <div>
              <h3 className="mb-1.5 text-[11px] uppercase tracking-wider text-[#8bc53f]">{t("browseByGenre")}</h3>
              <ul className="flex flex-col gap-1 text-[13px]">
                {shelves.genreShelves.map(({ genre }) => (
                  <li key={genre.slug}>
                    <Link className="text-[#c7d5e0] hover:text-white" href={`/store/browse?genre=${genre.slug}`}>
                      {genre.name}
                    </Link>
                  </li>
                ))}
                <li><Link className="text-gd-link hover:text-white" href="/store/browse">{t("allGames")} ({shelves.total})</Link></li>
              </ul>
            </div>
            <div>
              <h3 className="mb-1.5 text-[11px] uppercase tracking-wider text-[#8bc53f]">Platforms</h3>
              <ul className="flex flex-col gap-1 text-[13px]">
                <li><Link className="text-[#c7d5e0] hover:text-white" href="/store/browse?platform=html5">HTML5</Link></li>
                <li><Link className="text-[#c7d5e0] hover:text-white" href="/store/browse?platform=nes">NES homebrew</Link></li>
                <li><Link className="text-[#c7d5e0] hover:text-white" href="/store/browse?platform=gb">Game Boy homebrew</Link></li>
              </ul>
            </div>
          </aside>

          <div className="min-w-0 flex-1 space-y-10">
            {shelves.featured.length ? (
              <FeaturedCarousel games={shelves.featured} />
            ) : (
              <EmptyState title="The catalog is empty" icon={<Gamepad2 className="h-10 w-10" />}>
                Run <code className="gd-kbd">npm run db:seed</code> to add the approved seed games, or start a GitHub discovery run from the admin dashboard.
              </EmptyState>
            )}

            {/* Promotional banners */}
            <div className="grid gap-3 md:grid-cols-2">
              {retroHero && (
                <Link href="/store/retro" className="group relative block h-[160px] overflow-hidden rounded-[2px] shadow-lg shadow-black/40">
                  <GameArt src={retroHero.art.capsule} title={retroHero.title} slug={retroHero.slug} platform={retroHero.platform} className="opacity-60 transition-transform duration-500 group-hover:scale-105" sizes="600px" />
                  <div className="absolute inset-0 bg-gradient-to-r from-[#1a0f2e]/95 via-[#24124a]/70 to-transparent" />
                  <div className="absolute inset-0 flex flex-col justify-center p-5">
                    <span className="text-[11px] font-bold uppercase tracking-[0.25em] text-[#f0c040]">Retro Arcade</span>
                    <span className="mt-1 font-[family-name:var(--font-display)] text-2xl text-white">Homebrew classics, playable now</span>
                    <span className="mt-1 text-sm text-[#d6c8ff]">Open-source NES and Game Boy games running in built-in emulators.</span>
                  </div>
                </Link>
              )}
              <Link href="/store/queue" className="group relative block h-[160px] overflow-hidden rounded-[2px] bg-gradient-to-br from-[#1f5f87] via-[#173b63] to-[#0d1d38] shadow-lg shadow-black/40">
                <Shuffle className="absolute -right-4 -top-4 h-40 w-40 text-white/5 transition-transform duration-500 group-hover:rotate-12" aria-hidden />
                <div className="absolute inset-0 flex flex-col justify-center p-5">
                  <span className="text-[11px] font-bold uppercase tracking-[0.25em] text-gd-link">{t("discoveryQueue")}</span>
                  <span className="mt-1 font-[family-name:var(--font-display)] text-2xl text-white">Find your next favorite</span>
                  <span className="mt-1 text-sm text-[#bcd3e6]">Step through games picked from your library, wishlist and play history.</span>
                </div>
              </Link>
            </div>

            <section>
              <SectionHeading title={viewer ? t("recommendedForYou") : "Recommended picks"} href="/store/queue" linkLabel={t("discoveryQueue")}>
                {!viewer && <span className="hidden text-xs text-gd-dim sm:inline">Sign in for personalized recommendations</span>}
              </SectionHeading>
              <CapsuleRow games={recs} label="Recommended" />
            </section>

            <section>
              <SectionHeading title={shelves.trending.length ? t("trending") : t("popularGithub")} href={shelves.trending.length ? "/store/browse?sort=played" : "/store/browse?sort=stars"} />
              {shelves.trending.length ? <CapsuleRow games={shelves.trending} label={t("trending")} /> : <CapsuleRow games={shelves.popularOnGithub} label={t("popularGithub")} />}
              {!shelves.trending.length && <p className="mt-1 text-[11px] text-gd-dim">Nobody has played on GameDeck this week yet, so this shelf is ranked by GitHub stars.</p>}
            </section>

            <section>
              <SectionHeading title={t("retro")} href="/store/retro" />
              <CapsuleRow games={shelves.retro} label={t("retro")} />
            </section>

            <section>
              <SectionHeading title={t("recentlyAdded")} href="/store/browse?sort=newest" />
              <CapsuleRow games={shelves.recentlyAdded} label={t("recentlyAdded")} />
            </section>

            <div className="grid gap-8 xl:grid-cols-2">
              <section>
                <SectionHeading title={t("mostPlayed")} href="/store/browse?sort=played" />
                {shelves.mostPlayed.length ? (
                  <ol className="flex flex-col gap-1.5">
                    {shelves.mostPlayed.slice(0, 5).map((g, i) => (
                      <li key={g.id}>
                        <Link href={`/game/${g.slug}`} className="flex items-center gap-3 rounded-[2px] bg-[#16202d] pr-3 hover:bg-[#2a3f5a]">
                          <span className="w-6 text-center text-lg font-bold text-gd-dim">{i + 1}</span>
                          <span className="relative h-[45px] w-[96px] shrink-0 overflow-hidden"><GameArt src={g.art.capsule} title={g.title} slug={g.slug} platform={g.platform} sizes="96px" /></span>
                          <span className="min-w-0 flex-1 truncate text-sm text-white">{g.title}</span>
                          <span className="text-xs text-gd-muted">{Math.max(1, Math.round(g.totalPlaySeconds / 3600))} hrs played</span>
                        </Link>
                      </li>
                    ))}
                  </ol>
                ) : (
                  <EmptyState title="No play data yet">Play time is recorded from real sessions on GameDeck. Be the first to play something!</EmptyState>
                )}
              </section>
              <section>
                <SectionHeading title={t("topRated")} href="/store/browse?sort=rating" />
                {shelves.topRated.length ? (
                  <CapsuleRow games={shelves.topRated} label={t("topRated")} />
                ) : (
                  <EmptyState title="No reviews yet">Ratings come only from GameDeck players. Play a game and leave the first review.</EmptyState>
                )}
              </section>
            </div>

            <section className="rounded-[2px] bg-gradient-to-r from-[#2f4d16]/70 to-[#16202d] p-5">
              <div className="flex flex-col items-start gap-3 md:flex-row md:items-center md:justify-between">
                <div className="flex items-center gap-3">
                  <Sparkles className="h-8 w-8 text-[#a4d007]" aria-hidden />
                  <div>
                    <h2 className="gd-section-title">Free to play — every game</h2>
                    <p className="text-sm text-[#c7d5e0]">All {shelves.total} games on GameDeck are free, open-source projects. No purchases, ever.</p>
                  </div>
                </div>
                <Link href="/store/browse?playable=1" className="gd-btn gd-btn-green">Browse playable games</Link>
              </div>
            </section>

            {shelves.genreShelves.map(({ genre, games }) => (
              <section key={genre.slug}>
                <SectionHeading title={`${genre.name}`} href={`/store/browse?genre=${genre.slug}`} />
                <CapsuleRow games={games} label={genre.name} />
              </section>
            ))}

            <section>
              <SectionHeading title={t("recentlyUpdated")} href="/store/browse?sort=updated" />
              <CapsuleRow games={shelves.recentlyUpdated} label={t("recentlyUpdated")} />
            </section>

            <section>
              <SectionHeading title={t("browseByTag")} />
              <div className="flex flex-wrap gap-2">
                {shelves.tags.map((tg) => (
                  <Link key={tg.slug} href={`/store/browse?tag=${tg.slug}`} className="gd-btn gd-btn-soft min-h-[30px] text-[13px]">
                    <Layers className="h-3.5 w-3.5" aria-hidden /> {tg.name} <span className="text-[11px] opacity-60">{tg.count}</span>
                  </Link>
                ))}
              </div>
            </section>
          </div>
        </div>
      </PageContainer>
    </div>
  );
}
