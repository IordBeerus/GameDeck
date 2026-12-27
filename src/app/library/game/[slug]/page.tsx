import { Clock, Download, ExternalLink, Play, Settings2, Sparkles } from "lucide-react";
import type { Metadata } from "next";
import Image from "@/components/ui/smart-image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { GameActions } from "@/components/game/game-actions";
import { LibraryGameManage } from "@/components/library/library-game-manage";
import { Avatar } from "@/components/ui/avatar";
import { GameArt } from "@/components/ui/game-art";
import { formatDate, formatPlaytime, PLATFORM_LABEL, timeAgo } from "@/lib/format";
import { getGameBySlug } from "@/server/modules/catalog/queries";
import { listDiscussions, listReviews, listScreenshots } from "@/server/modules/community";
import { libraryState, getLibrary } from "@/server/modules/library";
import { recentSessions } from "@/server/modules/play";
import { getFeed } from "@/server/modules/social/activity";
import { listFriends } from "@/server/modules/social";
import { getViewer } from "@/server/session";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const d = await getGameBySlug((await params).slug);
  return { title: d ? `${d.game.title} — Library` : "Library" };
}

export default async function LibraryGamePage({ params }: { params: Promise<{ slug: string }> }) {
  const viewer = await getViewer();
  if (!viewer) return null;
  const d = await getGameBySlug((await params).slug);
  if (!d) notFound();
  const { game, card, currentVersion, repo } = d;
  const [state, sessions, discussions, reviews, shots, friends, entry] = await Promise.all([
    libraryState(viewer.id, game.id),
    recentSessions(viewer.id, game.id, 8),
    listDiscussions({ gameId: game.id, pageSize: 3 }),
    listReviews(game.id, { pageSize: 2 }),
    listScreenshots({ gameId: game.id, pageSize: 4 }),
    listFriends(viewer.id),
    getLibrary(viewer.id, { includeHidden: true }).then((l) => l.find((i) => i.id === game.id) ?? null),
  ]);
  const friendIds = friends.map((f) => f.id);
  const friendActivity = friendIds.length ? (await getFeed({ userIds: friendIds, gameId: game.id, limit: 5 })) : [];
  const friendsPlaying = friends.filter((f) => f.playing?.slug === game.slug);
  const hero = card.art.banner ?? card.art.screenshots[0]?.url ?? null;

  return (
    <div>
      <section className="relative h-[300px] overflow-hidden md:h-[380px]">
        <GameArt src={hero} title={game.title} slug={game.slug} platform={game.platform} sizes="100vw" priority variant="hero" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#1d2027] via-[#1d2027]/40 to-transparent" />
        <div className="absolute bottom-6 left-6 right-6">
          {card.art.logo ? (
            <div className="relative mb-2 h-20 w-64"><Image src={card.art.logo} alt={game.title} fill sizes="256px" className="object-contain object-left" /></div>
          ) : (
            <h1 className="font-[family-name:var(--font-display)] text-4xl font-bold text-white drop-shadow-lg md:text-5xl">{game.title}</h1>
          )}
        </div>
      </section>

      <div className="flex flex-wrap items-center gap-x-8 gap-y-3 bg-[#1a1d23]/90 px-6 py-4 shadow-lg shadow-black/30">
        {card.playable ? (
          <Link href={`/play/${game.slug}`} className="gd-btn gd-btn-green gd-btn-xl min-w-[170px]"><Play className="h-5 w-5 fill-current" /> PLAY</Link>
        ) : (
          <span className="gd-btn gd-btn-dark gd-btn-xl cursor-not-allowed opacity-60" aria-disabled title={game.launchError ?? "No browser build"}>NOT PLAYABLE</span>
        )}
        <div className="text-[12px] uppercase text-gd-dim">
          Last played
          <div className="text-[14px] normal-case text-[#dcdedf]">{state.lastPlayedAt ? timeAgo(state.lastPlayedAt) : "Never"}</div>
        </div>
        <div className="text-[12px] uppercase text-gd-dim">
          Play time
          <div className="flex items-center gap-1 text-[14px] normal-case text-[#dcdedf]"><Clock className="h-3.5 w-3.5" /> {formatPlaytime(state.playtimeSeconds)}</div>
        </div>
        <div className="text-[12px] uppercase text-gd-dim">
          Version
          <div className="text-[14px] normal-case text-[#dcdedf]">{currentVersion?.version ?? "—"}</div>
        </div>
        {entry?.updateAvailable && (
          <span className="flex items-center gap-1.5 rounded-[2px] bg-[#1a9fff]/20 px-2 py-1 text-[12px] text-[#8fd0ff]"><Sparkles className="h-4 w-4" /> Updated since you last played</span>
        )}
        <div className="ml-auto flex items-center gap-2">
          <Link href={`/game/${game.slug}`} className="gd-btn gd-btn-dark min-h-[32px] text-[13px]">Store page</Link>
          <Link href="/downloads" className="gd-btn gd-btn-dark min-h-[32px] text-[13px]" title="Offline & updates"><Download className="h-4 w-4" /></Link>
          <LibraryGameManage gameId={game.id} favorite={state.favorite} hidden={entry?.hidden ?? false} updateAvailable={entry?.updateAvailable ?? false} />
        </div>
      </div>

      <div className="grid gap-6 p-4 md:p-6 xl:grid-cols-[1fr_340px]">
        <div className="space-y-6">
          <section className="rounded-[2px] bg-black/25 p-4">
            <h2 className="mb-3 text-[13px] font-bold uppercase tracking-wider text-[#dcdedf]">Activity</h2>
            {sessions.length ? (
              <ul className="divide-y divide-white/5 text-[13px]">
                {sessions.map(({ s }) => (
                  <li key={s.id} className="flex justify-between py-2 text-[#c7d5e0]">
                    <span>{formatDate(s.startedAt, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</span>
                    <span className="text-gd-muted">{formatPlaytime(s.durationSeconds)}{s.status === "failed" ? " · failed to load" : ""}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[13px] text-gd-muted">You haven&apos;t played this yet. Sessions you play will appear here.</p>
            )}
          </section>

          <section className="rounded-[2px] bg-black/25 p-4">
            <h2 className="mb-3 text-[13px] font-bold uppercase tracking-wider text-[#dcdedf]">Screenshots</h2>
            {card.art.screenshots.length || shots.items.length ? (
              <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
                {[...shots.items.map((s) => ({ url: s.url, label: `By ${s.author.name}` })), ...card.art.screenshots.map((s) => ({ url: s.url, label: s.attribution }))].slice(0, 8).map((s) => (
                  <a key={s.url} href={s.url} target="_blank" rel="noreferrer" className="relative aspect-video overflow-hidden rounded-[2px]" title={s.label}>
                    <Image src={s.url} alt={s.label} fill sizes="240px" className="object-cover" />
                  </a>
                ))}
              </div>
            ) : (
              <p className="text-[13px] text-gd-muted">No screenshots yet. Use the camera button while playing to share one.</p>
            )}
          </section>

          <section className="rounded-[2px] bg-black/25 p-4">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-[13px] font-bold uppercase tracking-wider text-[#dcdedf]">Community</h2>
              <Link href={`/community/discussions?game=${game.slug}`} className="text-[12px] text-gd-link hover:text-white">Community hub</Link>
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <div>
                <h3 className="mb-2 text-[11px] uppercase text-gd-dim">Latest discussions</h3>
                {discussions.items.length ? (
                  <ul className="space-y-2 text-[13px]">
                    {discussions.items.map((dd) => (
                      <li key={dd.id}><Link href={`/community/discussions/${dd.id}`} className="text-[#c7d5e0] hover:text-white">{dd.title}</Link> <span className="text-[11px] text-gd-dim">· {dd.replyCount} replies</span></li>
                    ))}
                  </ul>
                ) : <p className="text-[12px] text-gd-muted">No discussions yet.</p>}
              </div>
              <div>
                <h3 className="mb-2 text-[11px] uppercase text-gd-dim">Helpful reviews</h3>
                {reviews.items.length ? (
                  <ul className="space-y-2 text-[13px]">
                    {reviews.items.map((r) => (
                      <li key={r.id} className="text-gd-muted"><span className={r.recommended ? "text-gd-pos" : "text-gd-neg"}>{r.recommended ? "Recommended" : "Not recommended"}</span> — “{r.body.slice(0, 90)}{r.body.length > 90 ? "…" : ""}” <span className="text-[11px] text-gd-dim">by {r.author.name}</span></li>
                    ))}
                  </ul>
                ) : <p className="text-[12px] text-gd-muted">No reviews yet. <Link href={`/game/${game.slug}#reviews`} className="gd-link">Write one</Link></p>}
              </div>
            </div>
          </section>
        </div>

        <aside className="space-y-4">
          <div className="rounded-[2px] bg-black/25 p-4">
            <h2 className="mb-3 text-[13px] font-bold uppercase tracking-wider text-[#dcdedf]">Friends</h2>
            {friendsPlaying.length > 0 && (
              <div className="mb-3 space-y-1.5">
                {friendsPlaying.map((f) => (
                  <Link key={f.id} href={`/profile/${f.username}`} className="flex items-center gap-2 text-[13px] text-[#a3cf06]"><Avatar user={f} size={24} playing /> {f.name} is playing now</Link>
                ))}
              </div>
            )}
            {friendActivity.length ? (
              <ul className="space-y-1.5 text-[12px] text-gd-muted">
                {friendActivity.map((a) => <li key={a.id}><span className="text-[#c7d5e0]">{a.user.name}</span> {a.type === "played" ? `played${a.data.minutes ? ` for ${a.data.minutes} min` : ""}` : a.type.replace("_", " ")} · {timeAgo(a.createdAt)}</li>)}
              </ul>
            ) : (
              <p className="text-[12px] text-gd-muted">{friends.length ? "None of your friends have played this yet." : <>Add friends to see what they play. <Link href="/friends" className="gd-link">Find friends</Link></>}</p>
            )}
          </div>
          <div className="rounded-[2px] bg-black/25 p-4">
            <h2 className="mb-3 flex items-center gap-1.5 text-[13px] font-bold uppercase tracking-wider text-[#dcdedf]"><Settings2 className="h-4 w-4" /> Game info</h2>
            <dl className="space-y-1.5 text-[12px]">
              <div className="flex justify-between gap-3"><dt className="text-gd-dim">Platform</dt><dd className="text-[#c7d5e0]">{PLATFORM_LABEL[game.platform]}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-gd-dim">Developer</dt><dd className="text-[#c7d5e0]">{game.developer}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-gd-dim">License</dt><dd className="text-[#c7d5e0]">{repo.licenseSpdx ?? "—"}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-gd-dim">Added</dt><dd className="text-[#c7d5e0]">{entry ? formatDate(entry.addedAt) : "—"}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-gd-dim">Last update</dt><dd className="text-[#c7d5e0]">{game.lastUpdatedAt ? formatDate(game.lastUpdatedAt) : "—"}</dd></div>
            </dl>
            <a href={repo.htmlUrl} target="_blank" rel="noreferrer" className="mt-3 flex items-center gap-1 text-[12px] text-gd-link hover:text-white">View source on GitHub <ExternalLink className="h-3 w-3" /></a>
          </div>
          <div className="rounded-[2px] bg-black/25 p-4">
            <h2 className="mb-3 text-[13px] font-bold uppercase tracking-wider text-[#dcdedf]">Manage</h2>
            <GameActions gameId={game.id} initial={{ inLibrary: state.inLibrary, favorite: state.favorite, inWishlist: state.inWishlist, collectionIds: state.collectionIds }} compact />
          </div>
        </aside>
      </div>
    </div>
  );
}
