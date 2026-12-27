import { Lock } from "lucide-react";
import type { Metadata } from "next";
import Image from "@/components/ui/smart-image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { and, eq, or } from "drizzle-orm";
import { ProfileActions } from "@/components/social/profile-actions";
import { Avatar } from "@/components/ui/avatar";
import { GameArt } from "@/components/ui/game-art";
import { EmptyState, PageContainer } from "@/components/ui/misc";
import { formatDate, formatPlaytime, timeAgo } from "@/lib/format";
import { db, schema } from "@/server/db";
import { listReviews, listScreenshots } from "@/server/modules/community";
import { getLibrary } from "@/server/modules/library";
import { currentlyPlaying } from "@/server/modules/play";
import { canMessage, canSee, listFriends, presence, relationship } from "@/server/modules/social";
import { getFeed } from "@/server/modules/social/activity";
import { getViewer } from "@/server/session";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ username: string }> }): Promise<Metadata> {
  const u = await db.query.user.findFirst({ where: eq(schema.user.username, (await params).username.toLowerCase()) });
  return { title: u ? `${u.name} (@${u.username})` : "Profile not found" };
}

const VERB: Record<string, string> = { library_add: "added", played: "played", review: "reviewed", discussion: "posted in", reply: "replied about", screenshot: "shared a screenshot of", wishlist: "wishlisted", friend: "made a new friend" };

export default async function ProfilePage({ params }: { params: Promise<{ username: string }> }) {
  const viewer = await getViewer();
  const u = await db.query.user.findFirst({ where: eq(schema.user.username, (await params).username.toLowerCase()) });
  if (!u) notFound();
  const [rel, playing] = await Promise.all([relationship(viewer?.id ?? null, u.id), currentlyPlaying([u.id])]);
  const visibleProfile = await canSee(viewer, u.id, u.profileVisibility);
  const visibleLibrary = await canSee(viewer, u.id, u.libraryVisibility);
  const pres = presence(u, playing.get(u.id));
  const req =
    rel === "incoming" || rel === "outgoing"
      ? await db.query.friendRequest.findFirst({
          where: and(eq(schema.friendRequest.status, "pending"), or(and(eq(schema.friendRequest.fromUserId, u.id), eq(schema.friendRequest.toUserId, viewer!.id)), and(eq(schema.friendRequest.fromUserId, viewer!.id), eq(schema.friendRequest.toUserId, u.id)))),
        })
      : null;
  const messageable = viewer && viewer.id !== u.id ? (await canMessage(viewer, u.id)).ok : false;

  const [library, feed, reviews, shots, friends] = visibleProfile
    ? await Promise.all([
        visibleLibrary ? getLibrary(u.id) : Promise.resolve([]),
        getFeed({ userIds: [u.id], limit: 12 }),
        listReviews(null, { userId: u.id, pageSize: 3 }),
        listScreenshots({ userId: u.id, pageSize: 6 }),
        listFriends(u.id),
      ])
    : [[], [], { items: [], total: 0 }, { items: [], total: 0 }, []];
  const recent = [...library].filter((g) => g.lastPlayedAt).sort((a, b) => (b.lastPlayedAt ?? "").localeCompare(a.lastPlayedAt ?? "")).slice(0, 4);
  const hours = library.reduce((s, g) => s + g.playtimeSeconds, 0);
  const banner = recent[0]?.art.capsule ?? library[0]?.art.capsule ?? null;

  return (
    <div className="relative">
      <div className="absolute inset-x-0 top-0 h-[320px] overflow-hidden" aria-hidden>
        {banner && <Image src={banner} alt="" fill sizes="100vw" className="scale-110 object-cover opacity-25 blur-xl" />}
        <div className="gd-hero-fade absolute inset-0" />
      </div>
      <PageContainer className="relative pt-8">
        <header className="flex flex-col gap-5 rounded-[2px] bg-black/40 p-5 md:flex-row md:items-center">
          <Avatar user={u} size={140} online={pres.online} playing={!!pres.playing} className="!rounded-[3px]" />
          <div className="min-w-0 flex-1">
            <h1 className="text-[26px] text-white">{u.name}</h1>
            <div className="text-[13px] text-gd-dim">@{u.username} · Member since {formatDate(u.createdAt, { month: "long", year: "numeric" })}{u.role === "admin" && <span className="ml-2 rounded-[2px] bg-[#1a9fff]/25 px-1.5 py-0.5 text-[11px] text-[#8fd0ff]">GameDeck staff</span>}</div>
            {visibleProfile && u.bio && <p className="mt-3 max-w-2xl whitespace-pre-line text-[14px] text-[#c7d5e0]">{u.bio}</p>}
          </div>
          <div className="flex flex-col items-start gap-3 md:items-end">
            <div className="text-[14px]">
              {pres.playing ? <span className="text-[#a3cf06]">Currently in-game<br /><Link href={`/game/${pres.playing.slug}`} className="text-white hover:underline">{pres.playing.title}</Link></span> : pres.online ? <span className="text-[#57cbde]">Currently Online</span> : <span className="text-gd-muted">{pres.lastSeenAt ? `Last online ${timeAgo(pres.lastSeenAt)}` : "Offline"}</span>}
            </div>
            <ProfileActions user={{ id: u.id, username: u.username, name: u.name }} relationship={rel} requestId={req?.id ?? null} canMessage={messageable} />
          </div>
        </header>

        {!visibleProfile ? (
          <div className="mt-6"><EmptyState title={u.profileVisibility === "friends" ? "This profile is visible to friends only" : "This profile is private"} icon={<Lock className="h-10 w-10" />} /></div>
        ) : (
          <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_300px]">
            <div className="space-y-6">
              <section className="rounded-[2px] bg-black/25 p-4">
                <div className="mb-3 flex items-end justify-between">
                  <h2 className="text-[15px] text-white">Recent activity</h2>
                  {visibleLibrary && <span className="text-[13px] text-gd-muted">{formatPlaytime(hours)} total</span>}
                </div>
                {!visibleLibrary ? (
                  <p className="text-[13px] text-gd-muted">{u.name}&apos;s game details are private.</p>
                ) : recent.length ? (
                  <ul className="space-y-2">
                    {recent.map((g) => (
                      <li key={g.id} className="flex items-center gap-3 rounded-[2px] bg-black/20 p-2">
                        <Link href={`/game/${g.slug}`} className="relative h-[69px] w-[184px] shrink-0 overflow-hidden rounded-[2px]"><GameArt src={g.art.capsule} title={g.title} slug={g.slug} platform={g.platform} sizes="184px" /></Link>
                        <div className="min-w-0 flex-1">
                          <Link href={`/game/${g.slug}`} className="text-[15px] text-white hover:text-gd-link">{g.title}</Link>
                          <div className="text-[12px] text-gd-muted">{formatPlaytime(g.playtimeSeconds)} on record · last played {timeAgo(g.lastPlayedAt)}</div>
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-[13px] text-gd-muted">No games played recently.</p>
                )}
              </section>

              <section className="rounded-[2px] bg-black/25 p-4">
                <h2 className="mb-3 text-[15px] text-white">Activity feed</h2>
                {feed.length ? (
                  <ul className="space-y-2 text-[13px]">
                    {feed.map((a) => (
                      <li key={a.id} className="flex justify-between gap-3 border-b border-white/5 pb-2 text-gd-muted">
                        <span>
                          {VERB[a.type] ?? a.type} {a.game ? <Link href={`/game/${a.game.slug}`} className="gd-link">{a.game.title}</Link> : null}
                          {a.type === "played" && a.data.minutes ? ` for ${a.data.minutes} min` : ""}
                          {a.type === "review" ? ` — ${a.data.recommended ? "recommended" : "not recommended"}` : ""}
                          {(a.type === "discussion" || a.type === "reply") && a.targetId ? <> · <Link href={`/community/discussions/${a.targetId}`} className="gd-link">{String(a.data.title ?? "discussion")}</Link></> : null}
                        </span>
                        <span className="shrink-0 text-[11px] text-gd-dim">{timeAgo(a.createdAt)}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-[13px] text-gd-muted">No public activity yet.</p>
                )}
              </section>

              {reviews.items.length > 0 && (
                <section className="rounded-[2px] bg-black/25 p-4">
                  <h2 className="mb-3 text-[15px] text-white">Reviews ({reviews.total})</h2>
                  <ul className="space-y-3">
                    {reviews.items.map((r) => (
                      <li key={r.id} className="rounded-[2px] bg-black/20 p-3 text-[13px]">
                        <Link href={`/game/${r.game.slug}#reviews`} className="text-white hover:text-gd-link">{r.game.title}</Link> — <span className={r.recommended ? "text-gd-pos" : "text-gd-neg"}>{r.recommended ? "Recommended" : "Not recommended"}</span>
                        <p className="mt-1 line-clamp-3 text-gd-muted">{r.body}</p>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {shots.items.length > 0 && (
                <section className="rounded-[2px] bg-black/25 p-4">
                  <h2 className="mb-3 text-[15px] text-white">Screenshots</h2>
                  <div className="grid grid-cols-2 gap-2 md:grid-cols-3">
                    {shots.items.map((s) => (
                      <a key={s.id} href={s.url} target="_blank" rel="noreferrer" className="relative aspect-video overflow-hidden rounded-[2px]" title={s.caption || s.game.title}>
                        <Image src={s.url} alt={s.caption || `${s.game.title} screenshot`} fill sizes="300px" className="object-cover" />
                      </a>
                    ))}
                  </div>
                </section>
              )}
            </div>
            <aside className="space-y-4">
              <div className="rounded-[2px] bg-black/25 p-4">
                <h2 className="mb-2 text-[15px] text-white">Stats</h2>
                <dl className="space-y-1 text-[13px]">
                  <div className="flex justify-between"><dt className="text-gd-muted">Games</dt><dd className="text-white">{visibleLibrary ? library.length : "Private"}</dd></div>
                  <div className="flex justify-between"><dt className="text-gd-muted">Hours played</dt><dd className="text-white">{visibleLibrary ? Math.round(hours / 3600) : "Private"}</dd></div>
                  <div className="flex justify-between"><dt className="text-gd-muted">Reviews</dt><dd className="text-white">{reviews.total}</dd></div>
                  <div className="flex justify-between"><dt className="text-gd-muted">Screenshots</dt><dd className="text-white">{shots.total}</dd></div>
                </dl>
              </div>
              <div className="rounded-[2px] bg-black/25 p-4">
                <h2 className="mb-2 text-[15px] text-white">Friends <span className="text-gd-dim">{friends.length}</span></h2>
                {friends.length ? (
                  <ul className="space-y-1.5">
                    {friends.slice(0, 8).map((f) => (
                      <li key={f.id}><Link href={`/profile/${f.username}`} className="flex items-center gap-2 text-[13px] text-[#c7d5e0] hover:text-white"><Avatar user={f} size={28} online={f.online} playing={!!f.playing} /> {f.name}</Link></li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-[12px] text-gd-muted">No friends yet.</p>
                )}
              </div>
            </aside>
          </div>
        )}
      </PageContainer>
    </div>
  );
}
