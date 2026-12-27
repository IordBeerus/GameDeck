import { Lock, MessageSquare, Pin } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { eq } from "drizzle-orm";
import { CommunityNav } from "@/components/community/community-nav";
import { EmptyState, PageContainer, Pagination } from "@/components/ui/misc";
import { timeAgo } from "@/lib/format";
import { db, schema } from "@/server/db";
import { listDiscussions } from "@/server/modules/community";

export const metadata: Metadata = { title: "Discussions" };
export const dynamic = "force-dynamic";

export default async function DiscussionsPage({ searchParams }: { searchParams: Promise<{ game?: string; page?: string; q?: string; scope?: string }> }) {
  const p = await searchParams;
  const game = p.game ? await db.query.game.findFirst({ where: eq(schema.game.slug, p.game) }) : null;
  const result = await listDiscussions({ gameId: game?.id ?? null, scope: p.scope === "general" ? "general" : "all", page: Number(p.page ?? 1), q: p.q });
  const href = (page: number) => `/community/discussions?${new URLSearchParams({ ...(p.game ? { game: p.game } : {}), ...(p.q ? { q: p.q } : {}), ...(p.scope ? { scope: p.scope } : {}), page: String(page) })}`;
  return (
    <div>
      <CommunityNav active="discussions" />
      <PageContainer>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-[20px] text-white">{game ? `${game.title} discussions` : p.scope === "general" ? "General discussions" : "All discussions"}</h2>
            {game && <Link href={`/game/${game.slug}`} className="text-[12px] text-gd-link hover:text-white">← Back to {game.title}</Link>}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <form className="flex" role="search">
              {p.game && <input type="hidden" name="game" value={p.game} />}
              <input name="q" defaultValue={p.q} placeholder="Search discussions" aria-label="Search discussions" className="gd-input w-[220px] py-1.5" />
            </form>
            {!game && (
              <Link href={p.scope === "general" ? "/community/discussions" : "/community/discussions?scope=general"} className="gd-btn gd-btn-dark min-h-[32px] text-[13px]">{p.scope === "general" ? "All topics" : "General only"}</Link>
            )}
            <Link href={`/community/discussions/new${game ? `?game=${game.slug}` : ""}`} className="gd-btn gd-btn-green min-h-[32px] text-[13px]">Start a new discussion</Link>
          </div>
        </div>
        {result.items.length ? (
          <div className="overflow-hidden rounded-[2px] bg-black/20">
            <div className="hidden grid-cols-[1fr_100px_140px] gap-3 border-b border-white/5 px-3 py-2 text-[11px] uppercase tracking-wider text-gd-dim md:grid">
              <span>Topic</span><span className="text-right">Replies</span><span className="text-right">Last activity</span>
            </div>
            <ul className="divide-y divide-white/5">
              {result.items.map((d) => (
                <li key={d.id} className="grid gap-1 px-3 py-2.5 hover:bg-white/5 md:grid-cols-[1fr_100px_140px] md:items-center md:gap-3">
                  <div className="min-w-0">
                    <Link href={`/community/discussions/${d.id}`} className="flex items-center gap-1.5 text-[14px] text-[#c7d5e0] hover:text-white">
                      {d.pinned && <Pin className="h-3.5 w-3.5 text-[#f0c040]" aria-label="Pinned" />}
                      {d.locked && <Lock className="h-3.5 w-3.5 text-gd-dim" aria-label="Locked" />}
                      <span className="truncate">{d.title}</span>
                    </Link>
                    <div className="truncate text-[11px] text-gd-dim">{d.game && !game ? <><Link href={`/game/${d.game.slug}`} className="hover:text-white">{d.game.title}</Link> · </> : null}by {d.author ? <Link href={`/profile/${d.author.username}`} className="hover:text-white">{d.author.name}</Link> : "Deleted user"} · {timeAgo(d.createdAt)}</div>
                  </div>
                  <span className="text-[12px] text-gd-muted md:text-right"><MessageSquare className="mr-1 inline h-3 w-3 md:hidden" />{d.replyCount}</span>
                  <span className="text-[12px] text-gd-dim md:text-right">{timeAgo(d.lastActivityAt)}</span>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <EmptyState title={p.q ? "No discussions match your search" : "No discussions yet"} action={<Link href={`/community/discussions/new${game ? `?game=${game.slug}` : ""}`} className="gd-btn gd-btn-blue">Start the first one</Link>} />
        )}
        <Pagination page={result.page} pages={result.pages} hrefFor={href} />
      </PageContainer>
    </div>
  );
}
