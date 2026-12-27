import { MessageSquare, ThumbsDown, ThumbsUp } from "lucide-react";
import type { Metadata } from "next";
import Image from "@/components/ui/smart-image";
import Link from "next/link";
import { CommunityNav } from "@/components/community/community-nav";
import { Avatar } from "@/components/ui/avatar";
import { EmptyState, PageContainer, SectionHeading } from "@/components/ui/misc";
import { timeAgo } from "@/lib/format";
import { listDiscussions, listReviews, listScreenshots } from "@/server/modules/community";
import { getFeed } from "@/server/modules/social/activity";

export const metadata: Metadata = { title: "Community" };
export const dynamic = "force-dynamic";

const VERB: Record<string, string> = { library_add: "added", played: "played", review: "reviewed", discussion: "started a discussion about", reply: "replied in a discussion about", screenshot: "shared a screenshot of", wishlist: "wishlisted", friend: "made a new friend" };

export default async function CommunityHome() {
  const [feed, discussions, reviews, shots] = await Promise.all([getFeed({ limit: 15 }), listDiscussions({ pageSize: 6 }), listReviews(null, { sort: "recent", pageSize: 4 }), listScreenshots({ pageSize: 8 })]);
  return (
    <div>
      <CommunityNav active="home" />
      <PageContainer className="grid gap-8 lg:grid-cols-[1fr_340px]">
        <div className="space-y-8">
          <section>
            <SectionHeading title="Screenshots" href="/community/screenshots" />
            {shots.items.length ? (
              <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
                {shots.items.map((s) => (
                  <a key={s.id} href={s.url} target="_blank" rel="noreferrer" className="group relative aspect-video overflow-hidden rounded-[2px]">
                    <Image src={s.url} alt={s.caption || `${s.game.title} screenshot by ${s.author.name}`} fill sizes="300px" className="object-cover transition-transform group-hover:scale-105" />
                    <span className="absolute inset-x-0 bottom-0 truncate bg-gradient-to-t from-black/80 px-2 py-1 text-[11px] text-white opacity-0 group-hover:opacity-100">{s.game.title} · {s.author.name}</span>
                  </a>
                ))}
              </div>
            ) : (
              <EmptyState title="No screenshots yet">Use the camera button in the game player to capture and share a moment.</EmptyState>
            )}
          </section>
          <section>
            <SectionHeading title="Latest discussions" href="/community/discussions" linkLabel="All discussions" />
            {discussions.items.length ? (
              <ul className="divide-y divide-white/5 rounded-[2px] bg-black/20">
                {discussions.items.map((d) => (
                  <li key={d.id} className="flex items-center gap-3 px-3 py-2.5">
                    <MessageSquare className="h-4 w-4 shrink-0 text-gd-dim" aria-hidden />
                    <div className="min-w-0 flex-1">
                      <Link href={`/community/discussions/${d.id}`} className="block truncate text-[14px] text-[#c7d5e0] hover:text-white">{d.title}</Link>
                      <span className="text-[11px] text-gd-dim">{d.game ? <Link href={`/game/${d.game.slug}`} className="hover:text-white">{d.game.title}</Link> : "General"} · {d.author?.name ?? "Deleted user"}</span>
                    </div>
                    <span className="shrink-0 text-right text-[11px] text-gd-dim">{d.replyCount} replies<br />{timeAgo(d.lastActivityAt)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState title="No discussions yet" action={<Link href="/community/discussions/new" className="gd-btn gd-btn-blue">Start a discussion</Link>} />
            )}
          </section>
          <section>
            <SectionHeading title="Recent reviews" href="/community/reviews" />
            {reviews.items.length ? (
              <div className="grid gap-3 md:grid-cols-2">
                {reviews.items.map((r) => (
                  <article key={r.id} className="rounded-[2px] bg-[#16202d] p-3">
                    <div className="mb-2 flex items-center gap-2">
                      {r.recommended ? <ThumbsUp className="h-5 w-5 text-gd-pos" /> : <ThumbsDown className="h-5 w-5 text-gd-neg" />}
                      <Link href={`/game/${r.game.slug}#reviews`} className="truncate text-[14px] text-white hover:text-gd-link">{r.game.title}</Link>
                    </div>
                    <p className="line-clamp-4 text-[13px] text-gd-muted">{r.body}</p>
                    <div className="mt-2 flex items-center gap-2 text-[11px] text-gd-dim"><Avatar user={r.author} size={20} /> {r.author.name} · {timeAgo(r.createdAt)}</div>
                  </article>
                ))}
              </div>
            ) : (
              <EmptyState title="No reviews yet">Reviews appear here once players post them on game pages.</EmptyState>
            )}
          </section>
        </div>
        <aside>
          <h2 className="gd-section-title mb-2">Player activity</h2>
          {feed.length ? (
            <ul className="space-y-2 rounded-[2px] bg-black/20 p-3">
              {feed.map((a) => (
                <li key={a.id} className="flex gap-2 text-[12px]">
                  <Avatar user={a.user} size={28} />
                  <span className="text-gd-muted">
                    <Link href={`/profile/${a.user.username}`} className="text-[#c7d5e0] hover:text-white">{a.user.name}</Link> {VERB[a.type] ?? a.type}{" "}
                    {a.game && <Link href={`/game/${a.game.slug}`} className="gd-link">{a.game.title}</Link>}
                    {a.type === "played" && a.data.minutes ? ` for ${a.data.minutes} min` : ""}
                    <span className="block text-[11px] text-gd-dim">{timeAgo(a.createdAt)}</span>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState title="It's quiet here">Activity from players with public profiles will show up as people play, review and post.</EmptyState>
          )}
        </aside>
      </PageContainer>
    </div>
  );
}
