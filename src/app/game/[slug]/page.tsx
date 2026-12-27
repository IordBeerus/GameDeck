import { Clock, Code2, ExternalLink, GitFork, Info, Keyboard, MessageSquare, Play, Scale, Star, Users } from "lucide-react";
import type { Metadata } from "next";
import Image from "@/components/ui/smart-image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { GameCard } from "@/components/game/game-card";
import { GameActions } from "@/components/game/game-actions";
import { MediaGallery } from "@/components/game/media-gallery";
import { ReviewsSection } from "@/components/game/reviews-section";
import { ViewTracker } from "@/components/game/view-tracker";
import { Avatar } from "@/components/ui/avatar";
import { GameArt } from "@/components/ui/game-art";
import { PageContainer } from "@/components/ui/misc";
import { ReviewBadge } from "@/components/ui/review-badge";
import { formatDate, formatNumber, formatPlaytime, PLATFORM_LABEL, timeAgo } from "@/lib/format";
import { getGameBySlug, relatedGames } from "@/server/modules/catalog/queries";
import { listDiscussions, listScreenshots } from "@/server/modules/community";
import { getAdapter } from "@/server/modules/launch/adapters";
import { libraryState } from "@/server/modules/library";
import { recentSessions } from "@/server/modules/play";
import { getFeed } from "@/server/modules/social/activity";
import { getViewer } from "@/server/session";
import { gameOrigin } from "@/server/env";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const d = await getGameBySlug((await params).slug);
  if (!d) return { title: "Game not found" };
  return { title: d.game.title, description: d.game.shortDescription, openGraph: { images: [d.card.art.capsule ?? `/api/cover/${d.game.slug}`] } };
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-2 py-0.5 text-[12px]">
      <span className="w-[108px] shrink-0 uppercase text-gd-dim">{label}</span>
      <span className="min-w-0 text-[#c7d5e0]">{children}</span>
    </div>
  );
}

const ACTIVITY_TEXT: Record<string, string> = { library_add: "added this game to their library", played: "played", review: "reviewed this game", discussion: "started a discussion", reply: "replied in a discussion", screenshot: "shared a screenshot", wishlist: "added this to their wishlist" };

export default async function GamePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const viewer = await getViewer();
  const d = await getGameBySlug(slug, { includeUnpublished: viewer?.role === "admin" });
  if (!d) notFound();
  const { game, repo, card, versions, currentVersion, assets } = d;
  const [state, related, discussions, shots, feed, mySessions] = await Promise.all([
    libraryState(viewer?.id ?? null, game.id),
    relatedGames(game.id, 8),
    listDiscussions({ gameId: game.id, pageSize: 4 }),
    listScreenshots({ gameId: game.id, pageSize: 6 }),
    getFeed({ gameId: game.id, limit: 6 }),
    viewer ? recentSessions(viewer.id, game.id, 5) : Promise.resolve([]),
  ]);
  const adapter = getAdapter(game.adapter);
  const video = assets.find((a) => a.kind === "video");
  const gallery = card.art.screenshots;
  const bg = card.art.screenshots[0]?.url ?? null;
  const license = repo.licenseCheck;
  const compat = game.browserCompat;
  const genre = card.genres[0];

  return (
    <div className="relative">
      <ViewTracker gameId={game.id} slug={game.slug} />
      {/* page background art, like Steam's app background */}
      {bg && (
        <div className="pointer-events-none absolute inset-x-0 top-0 h-[720px] overflow-hidden" aria-hidden>
          <Image src={bg} alt="" fill sizes="100vw" className="scale-110 object-cover opacity-25 blur-2xl" />
          <div className="gd-hero-fade absolute inset-0" />
        </div>
      )}
      <PageContainer className="relative pt-6">
        {game.status !== "approved" && (
          <div className="mb-3 rounded-[2px] border border-[#f0c040]/40 bg-[#f0c040]/10 px-3 py-2 text-[13px] text-[#f0d080]">
            Admin preview — this game is <b>{game.status.replace("_", " ")}</b> and not visible in the store. <Link href={`/admin/games/${game.id}`} className="underline">Open review</Link>
          </div>
        )}
        <nav aria-label="Breadcrumb" className="text-[12px] text-gd-dim">
          <Link href="/store/browse" className="hover:text-white">All Games</Link>
          {genre && (<> <span aria-hidden>›</span> <Link href={`/store/browse?genre=${genre.slug}`} className="hover:text-white">{genre.name} Games</Link></>)}
          <span aria-hidden> › </span>
          <span>{game.title}</span>
        </nav>
        <div className="mb-3 mt-1 flex flex-wrap items-end justify-between gap-3">
          <h1 className="font-[family-name:var(--font-display)] text-[26px] leading-tight text-white md:text-[30px]">{game.title}</h1>
          <Link href={`/community/discussions?game=${game.slug}`} className="gd-btn gd-btn-dark min-h-[30px] text-[13px]">
            <Users className="h-4 w-4" /> Community Hub
          </Link>
        </div>

        {/* ── top: media + sidebar ── */}
        <div className="flex flex-col gap-4 rounded-[2px] bg-black/25 p-3 lg:flex-row lg:p-4">
          <div className="min-w-0 lg:w-[62%]">
            <MediaGallery title={game.title} slug={game.slug} platform={game.platform} images={gallery.map((s) => ({ url: s.url, attribution: s.attribution }))} video={video ? { url: video.url, attribution: video.attribution } : null} />
          </div>
          <aside className="flex flex-col gap-3 lg:w-[38%]" aria-label="Game summary">
            <div className="relative aspect-[460/215] w-full overflow-hidden rounded-[2px]">
              <GameArt src={card.art.banner ?? card.art.capsule} title={game.title} slug={game.slug} platform={game.platform} sizes="460px" priority />
            </div>
            <p className="text-[13px] leading-relaxed text-[#c6d4df]">{game.shortDescription}</p>
            <div className="space-y-0.5">
              <Row label="All reviews"><ReviewBadge positive={game.positiveReviewCount} total={game.reviewCount} /></Row>
              <Row label="Release date">{game.releaseDate ? formatDate(game.releaseDate) : <span className="text-gd-dim">Not specified by the developer</span>}</Row>
              <Row label="Developer"><a href={game.developerUrl ?? repo.htmlUrl} target="_blank" rel="noreferrer" className="gd-link">{game.developer}</a></Row>
              <Row label="Source"><a href={repo.htmlUrl} target="_blank" rel="noreferrer" className="gd-link">{repo.fullName}</a></Row>
              <Row label="License">{repo.licenseSpdx ?? <span className="text-gd-dim">Unknown</span>}</Row>
            </div>
            <div>
              <div className="mb-1 text-[11px] text-gd-dim">Tags from the repository and catalog metadata:</div>
              <div className="flex flex-wrap gap-1">
                {card.tags.map((t) => (
                  <Link key={t.slug} href={`/store/browse?tag=${t.slug}`} className="gd-tag">{t.name}</Link>
                ))}
              </div>
            </div>
          </aside>
        </div>

        {/* ── action row ── */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-[2px] bg-gradient-to-r from-[#4c6b22]/40 via-[#1d2b3c] to-[#1d2b3c] px-4 py-3">
          <GameActions gameId={game.id} initial={{ inLibrary: state.inLibrary, favorite: state.favorite, inWishlist: state.inWishlist, collectionIds: state.collectionIds }} />
          {state.inLibrary && (
            <span className="flex items-center gap-1.5 text-[12px] text-[#a4d007]"><Clock className="h-4 w-4" /> {formatPlaytime(state.playtimeSeconds)} on record{state.lastPlayedAt ? ` · last played ${timeAgo(state.lastPlayedAt)}` : ""}</span>
          )}
        </div>

        <div className="mt-6 flex flex-col gap-8 lg:flex-row">
          {/* ── left column ── */}
          <div className="min-w-0 space-y-8 lg:w-[66%]">
            {/* purchase-box-style play panel */}
            <section aria-labelledby="play-title" className="relative rounded-[2px] bg-gradient-to-r from-[#62a7e3]/20 to-[#16202d] p-4 shadow-lg shadow-black/30">
              <h2 id="play-title" className="mb-1 text-[21px] text-white">Play {game.title}</h2>
              <div className="flex flex-wrap items-center gap-2 text-[12px] text-gd-muted">
                <span className="rounded-[2px] bg-black/40 px-2 py-0.5">{PLATFORM_LABEL[game.platform]}</span>
                <span>{adapter.label}</span>
                {currentVersion && <span>· Version {currentVersion.version}</span>}
              </div>
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                <span className="text-[13px] text-[#a4d007]">Free · Open source</span>
                {card.playable ? (
                  <Link href={`/play/${game.slug}`} className="gd-btn gd-btn-green gd-btn-xl">
                    <Play className="h-5 w-5 fill-current" /> Play in Browser
                  </Link>
                ) : (
                  <div className="max-w-md rounded-[2px] bg-black/40 p-3 text-[13px]">
                    <div className="mb-1 flex items-center gap-1.5 font-bold text-white"><Info className="h-4 w-4" /> Browser play unavailable</div>
                    <p className="text-gd-muted">
                      {game.adapter === "none"
                        ? (game.launchError ?? "This repository does not publish a compatible browser build.")
                        : game.launchStatus === "failed"
                          ? `The hosted build failed its launch test: ${game.launchError ?? "unknown error"}.`
                          : "The build for this game is still being installed. Check back shortly."}
                    </p>
                    <a href={game.repository.homepage ?? repo.htmlUrl} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1 text-gd-link hover:text-white">
                      Visit the project <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                )}
              </div>
            </section>

            <section aria-labelledby="about-title">
              <h2 id="about-title" className="gd-section-title mb-2 border-b border-[#66c0f4]/20 pb-1">About this game</h2>
              <div className="gd-prose" dangerouslySetInnerHTML={{ __html: game.description }} />
              <p className="mt-3 text-[11px] text-gd-dim">Description from the project README on GitHub ({repo.fullName}).</p>
            </section>

            <section aria-labelledby="controls-title">
              <h2 id="controls-title" className="gd-section-title mb-2 flex items-center gap-2 border-b border-[#66c0f4]/20 pb-1"><Keyboard className="h-4 w-4" /> Supported controls</h2>
              {game.controls?.items.length ? (
                <>
                  <table className="w-full max-w-lg text-[13px]">
                    <tbody>
                      {game.controls.items.map((c) => (
                        <tr key={c.action + c.keys} className="border-b border-white/5">
                          <td className="py-1.5 pr-4 text-[#c7d5e0]">{c.action}</td>
                          <td className="py-1.5 text-right"><span className="gd-kbd">{c.keys}</span></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <p className="mt-2 text-[11px] text-gd-dim">
                    {game.controls.source === "emulator" ? game.controls.notes : game.controls.source === "readme" ? "Extracted from the project README." : "Verified by a GameDeck administrator during review."}
                  </p>
                </>
              ) : (
                <p className="text-[13px] text-gd-muted">The project doesn&apos;t document its controls. Most games show instructions on their title screen.</p>
              )}
              <div className="mt-3 flex flex-wrap gap-2 text-[12px]">
                {compat?.keyboard && <span className="gd-tag">Keyboard</span>}
                {compat?.mouse && <span className="gd-tag">Mouse</span>}
                {compat?.touch && <span className="gd-tag">Touch</span>}
                {compat?.gamepad && <span className="gd-tag">Gamepad</span>}
              </div>
            </section>

            <section aria-labelledby="sysreq-title">
              <h2 id="sysreq-title" className="gd-section-title mb-2 border-b border-[#66c0f4]/20 pb-1">System requirements</h2>
              <div className="grid gap-4 text-[13px] sm:grid-cols-2">
                <ul className="space-y-1 text-[#acb2b8]">
                  <li><span className="text-gd-dim">Browser:</span> A current version of Chrome, Edge, Firefox or Safari</li>
                  <li><span className="text-gd-dim">Graphics:</span> {compat?.webgl ? "WebGL support required" : "Canvas 2D (any modern browser)"}</li>
                  <li><span className="text-gd-dim">WebAssembly:</span> {compat?.wasm || adapter.requirements.wasm ? "Required" : "Not required"}</li>
                  <li><span className="text-gd-dim">Audio:</span> Web Audio (optional)</li>
                </ul>
                <ul className="space-y-1 text-[#acb2b8]">
                  <li><span className="text-gd-dim">Download size:</span> {currentVersion?.sizeBytes ? `${(currentVersion.sizeBytes / 1e6).toFixed(1)} MB` : "Unknown"}</li>
                  <li><span className="text-gd-dim">Offline play:</span> {adapter.offline && card.playable ? "Supported — install from Downloads" : "Not available"}</li>
                  <li><span className="text-gd-dim">Runs in:</span> {adapter.emulator ? `${adapter.emulator.name} emulator (${adapter.emulator.license})` : "Sandboxed page on its own origin"}</li>
                  <li><span className="text-gd-dim">Install:</span> None — plays in your browser</li>
                </ul>
              </div>
            </section>

            <section aria-labelledby="license-title" id="license">
              <h2 id="license-title" className="gd-section-title mb-2 flex items-center gap-2 border-b border-[#66c0f4]/20 pb-1"><Scale className="h-4 w-4" /> License &amp; attribution</h2>
              <div className="space-y-2 text-[13px] text-[#acb2b8]">
                <p>
                  <span className="text-white">{repo.licenseName ?? repo.licenseSpdx ?? "Unknown license"}</span>
                  {repo.licenseSpdx ? ` (${repo.licenseSpdx})` : ""}
                  {license?.source === "file" ? " — identified from the repository's license file." : license?.source === "admin" ? " — confirmed by an administrator." : license?.source === "github" ? " — as detected by GitHub." : ""}
                </p>
                {game.licenseNote && <p className="text-gd-muted">Review note: {game.licenseNote}</p>}
                <p className="text-[12px] text-gd-dim">{game.attribution}</p>
                <div className="flex flex-wrap gap-2 pt-1">
                  <a href={`${repo.htmlUrl}`} target="_blank" rel="noreferrer" className="gd-btn gd-btn-soft min-h-[28px] text-[12px]"><Code2 className="h-3.5 w-3.5" /> Source code</a>
                  {(currentVersion?.commitSha || currentVersion?.ref) && (
                    <a
                      href={`${repo.htmlUrl}/tree/${encodeURIComponent(currentVersion.commitSha ?? currentVersion.ref ?? "")}`}
                      target="_blank"
                      rel="noreferrer"
                      className="gd-btn gd-btn-soft min-h-[28px] text-[12px]"
                      title="The exact source of the build hosted on GameDeck"
                    >
                      <Code2 className="h-3.5 w-3.5" /> Source of hosted build ({currentVersion.commitSha ? currentVersion.commitSha.slice(0, 7) : currentVersion.ref})
                    </a>
                  )}
                  {card.playable && (
                    <a href={`${gameOrigin(game.slug)}/__gamedeck/license`} target="_blank" rel="noreferrer" className="gd-btn gd-btn-soft min-h-[28px] text-[12px]">
                      Full license text
                    </a>
                  )}
                </div>
              </div>
            </section>

            <section aria-labelledby="versions-title">
              <h2 id="versions-title" className="gd-section-title mb-2 border-b border-[#66c0f4]/20 pb-1">Version history</h2>
              {repo.releases?.length || versions.length ? (
                <ol className="space-y-2 text-[13px]">
                  {versions.slice(0, 5).map((v) => (
                    <li key={v.id} className="rounded-[2px] bg-black/20 px-3 py-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-white">{v.name ?? v.version} <span className="text-gd-dim">({v.version})</span></span>
                        <span className="text-[11px] text-gd-dim">{v.publishedAt ? formatDate(v.publishedAt) : ""} {v.id === game.currentVersionId && <span className="ml-1 rounded-[2px] bg-[#4c6b22] px-1.5 py-0.5 text-[#d2efa9]">Hosted on GameDeck</span>}</span>
                      </div>
                      {v.notes && <p className="mt-1 line-clamp-3 whitespace-pre-line text-[12px] text-gd-muted">{v.notes}</p>}
                    </li>
                  ))}
                  {(repo.releases ?? []).filter((r) => !versions.some((v) => v.version === r.tag)).slice(0, 5).map((r) => (
                    <li key={r.tag} className="rounded-[2px] bg-black/10 px-3 py-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <a href={r.url ?? repo.htmlUrl} target="_blank" rel="noreferrer" className="text-[#c7d5e0] hover:text-white">{r.name ?? r.tag} <span className="text-gd-dim">({r.tag})</span></a>
                        <span className="text-[11px] text-gd-dim">{r.publishedAt ? formatDate(r.publishedAt) : ""} · GitHub release</span>
                      </div>
                      {r.body && <p className="mt-1 line-clamp-2 text-[12px] text-gd-muted">{r.body}</p>}
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="text-[13px] text-gd-muted">This project hasn&apos;t published releases.</p>
              )}
            </section>

            <ReviewsSection gameId={game.id} gameTitle={game.title} positive={game.positiveReviewCount} total={game.reviewCount} inLibrary={state.inLibrary} />

            {related.length > 0 && (
              <section aria-labelledby="related-title">
                <h2 id="related-title" className="gd-section-title mb-2 border-b border-[#66c0f4]/20 pb-1">More like this</h2>
                <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                  {related.slice(0, 8).map((g) => (
                    <GameCard key={g.id} game={g} size="sm" />
                  ))}
                </div>
              </section>
            )}
          </div>

          {/* ── right column ── */}
          <aside className="space-y-5 lg:w-[34%]" aria-label="Game information">
            {viewer && mySessions.length > 0 && (
              <div className="gd-panel rounded-[2px] p-3">
                <h3 className="mb-2 text-[11px] uppercase tracking-wider text-gd-link">Your recent activity</h3>
                <ul className="space-y-1 text-[12px] text-[#c7d5e0]">
                  {mySessions.map(({ s }) => (
                    <li key={s.id} className="flex justify-between"><span>{formatDate(s.startedAt, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</span><span className="text-gd-muted">{formatPlaytime(s.durationSeconds)}</span></li>
                  ))}
                </ul>
              </div>
            )}
            <div className="gd-panel rounded-[2px] p-3">
              <h3 className="mb-2 text-[11px] uppercase tracking-wider text-gd-link">Game details</h3>
              <Row label="Title">{game.title}</Row>
              <Row label="Genre">{card.genres.map((g, i) => (<span key={g.slug}>{i > 0 && ", "}<Link href={`/store/browse?genre=${g.slug}`} className="gd-link">{g.name}</Link></span>))}</Row>
              <Row label="Developer"><a href={game.developerUrl ?? "#"} target="_blank" rel="noreferrer" className="gd-link">{game.developer}</a></Row>
              <Row label="Platform">{PLATFORM_LABEL[game.platform]}</Row>
              <Row label="Language">{repo.language ?? "—"}</Row>
              <Row label="Last update">{game.lastUpdatedAt ? formatDate(game.lastUpdatedAt) : "—"}</Row>
              <Row label="Version">{currentVersion?.version ?? "—"}</Row>
              <Row label="Release">{game.releaseDate ? formatDate(game.releaseDate) : "Not specified"}</Row>
            </div>
            <div className="gd-panel rounded-[2px] p-3">
              <h3 className="mb-2 text-[11px] uppercase tracking-wider text-gd-link">Repository</h3>
              <a href={repo.htmlUrl} target="_blank" rel="noreferrer" className="mb-2 flex items-center gap-2 text-[13px] text-white hover:text-gd-link"><Code2 className="h-4 w-4" /> {repo.fullName}</a>
              <div className="grid grid-cols-3 gap-2 text-center text-[12px]">
                <div className="rounded-[2px] bg-black/30 py-2"><Star className="mx-auto mb-0.5 h-4 w-4 text-[#f0c040]" />{formatNumber(repo.stars)}<div className="text-[10px] text-gd-dim">stars</div></div>
                <div className="rounded-[2px] bg-black/30 py-2"><GitFork className="mx-auto mb-0.5 h-4 w-4 text-gd-link" />{formatNumber(repo.forks)}<div className="text-[10px] text-gd-dim">forks</div></div>
                <div className="rounded-[2px] bg-black/30 py-2"><Users className="mx-auto mb-0.5 h-4 w-4 text-[#a4d007]" />{repo.contributors?.length ?? "—"}<div className="text-[10px] text-gd-dim">contributors</div></div>
              </div>
              {repo.contributors?.length ? (
                <ul className="mt-3 space-y-1 text-[12px]">
                  {repo.contributors.slice(0, 5).map((c) => (
                    <li key={(c.login ?? c.name) as string} className="flex justify-between text-[#c7d5e0]">
                      {c.profileUrl ? <a href={c.profileUrl} target="_blank" rel="noreferrer" className="gd-link">{c.login}</a> : <span>{c.name}</span>}
                      <span className="text-gd-dim">{c.contributions} commits</span>
                    </li>
                  ))}
                </ul>
              ) : null}
              {repo.topics.length > 0 && <div className="mt-3 flex flex-wrap gap-1">{repo.topics.slice(0, 10).map((t) => <span key={t} className="rounded-[2px] bg-black/30 px-1.5 py-0.5 text-[10px] text-gd-muted">{t}</span>)}</div>}
              {repo.homepage && <a href={repo.homepage} target="_blank" rel="noreferrer" className="mt-3 flex items-center gap-1 text-[12px] text-gd-link hover:text-white">Project homepage <ExternalLink className="h-3 w-3" /></a>}
              {repo.lastSyncedAt && <p className="mt-2 text-[10px] text-gd-dim">Synced from GitHub {timeAgo(repo.lastSyncedAt)}</p>}
            </div>
            <div className="gd-panel rounded-[2px] p-3">
              <div className="mb-2 flex items-center justify-between">
                <h3 className="text-[11px] uppercase tracking-wider text-gd-link">Discussions</h3>
                <Link href={`/community/discussions?game=${game.slug}`} className="text-[11px] text-gd-link hover:text-white">View all</Link>
              </div>
              {discussions.items.length ? (
                <ul className="space-y-2">
                  {discussions.items.map((dd) => (
                    <li key={dd.id}>
                      <Link href={`/community/discussions/${dd.id}`} className="block text-[13px] text-[#c7d5e0] hover:text-white">{dd.title}</Link>
                      <span className="text-[11px] text-gd-dim"><MessageSquare className="mr-1 inline h-3 w-3" />{dd.replyCount} · {timeAgo(dd.lastActivityAt)}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-[12px] text-gd-muted">No discussions yet.</p>
              )}
              <Link href={`/community/discussions/new?game=${game.slug}`} className="gd-btn gd-btn-soft mt-3 min-h-[28px] w-full text-[12px]">Start a discussion</Link>
            </div>
            <div className="gd-panel rounded-[2px] p-3">
              <h3 className="mb-2 text-[11px] uppercase tracking-wider text-gd-link">Recent activity</h3>
              {feed.length ? (
                <ul className="space-y-2">
                  {feed.map((a) => (
                    <li key={a.id} className="flex gap-2 text-[12px]">
                      <Avatar user={a.user} size={24} />
                      <span className="text-gd-muted"><Link href={`/profile/${a.user.username}`} className="text-[#c7d5e0] hover:text-white">{a.user.name}</Link> {ACTIVITY_TEXT[a.type] ?? a.type}{a.type === "played" && a.data.minutes ? ` for ${a.data.minutes} min` : ""} · {timeAgo(a.createdAt)}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-[12px] text-gd-muted">No player activity yet.</p>
              )}
            </div>
            {shots.items.length > 0 && (
              <div className="gd-panel rounded-[2px] p-3">
                <div className="mb-2 flex items-center justify-between">
                  <h3 className="text-[11px] uppercase tracking-wider text-gd-link">Community screenshots</h3>
                  <Link href={`/community/screenshots?game=${game.slug}`} className="text-[11px] text-gd-link hover:text-white">View all</Link>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {shots.items.map((s) => (
                    <a key={s.id} href={s.url} target="_blank" rel="noreferrer" className="relative aspect-video overflow-hidden rounded-[2px]" title={s.caption || `By ${s.author.name}`}>
                      <Image src={s.url} alt={s.caption || `Screenshot by ${s.author.name}`} fill sizes="120px" className="object-cover" />
                    </a>
                  ))}
                </div>
              </div>
            )}
          </aside>
        </div>
      </PageContainer>
    </div>
  );
}
