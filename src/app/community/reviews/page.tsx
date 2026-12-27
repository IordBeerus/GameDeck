import { ThumbsDown, ThumbsUp } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { CommunityNav } from "@/components/community/community-nav";
import { Avatar } from "@/components/ui/avatar";
import { EmptyState, PageContainer, Pagination } from "@/components/ui/misc";
import { formatPlaytime, timeAgo } from "@/lib/format";
import { listReviews } from "@/server/modules/community";
import { getViewer } from "@/server/session";

export const metadata: Metadata = { title: "Reviews" };
export const dynamic = "force-dynamic";

export default async function ReviewsPage({ searchParams }: { searchParams: Promise<{ page?: string; sort?: string }> }) {
  const p = await searchParams;
  const viewer = await getViewer();
  const sort = p.sort === "helpful" ? "helpful" : "recent";
  const result = await listReviews(null, { sort, page: Number(p.page ?? 1), pageSize: 12, viewerId: viewer?.id });
  return (
    <div>
      <CommunityNav active="reviews" />
      <PageContainer>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-[20px] text-white">Player reviews</h2>
          <div className="flex gap-1">
            <Link href="/community/reviews?sort=recent" aria-current={sort === "recent" ? "page" : undefined} className={sort === "recent" ? "gd-btn gd-btn-blue min-h-[30px] text-[13px]" : "gd-btn gd-btn-dark min-h-[30px] text-[13px]"}>Most recent</Link>
            <Link href="/community/reviews?sort=helpful" aria-current={sort === "helpful" ? "page" : undefined} className={sort === "helpful" ? "gd-btn gd-btn-blue min-h-[30px] text-[13px]" : "gd-btn gd-btn-dark min-h-[30px] text-[13px]"}>Most helpful</Link>
          </div>
        </div>
        {result.items.length ? (
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {result.items.map((r) => (
              <article key={r.id} className="flex flex-col rounded-[2px] bg-[#16202d] p-3">
                <Link href={`/game/${r.game.slug}#reviews`} className="mb-2 truncate text-[15px] text-white hover:text-gd-link">{r.game.title}</Link>
                <div className={`mb-2 flex items-center gap-2 rounded-[2px] p-2 ${r.recommended ? "bg-[#66c0f4]/10" : "bg-[#a34c25]/15"}`}>
                  {r.recommended ? <ThumbsUp className="h-5 w-5 text-gd-pos" /> : <ThumbsDown className="h-5 w-5 text-gd-neg" />}
                  <span className="text-[13px] text-white">{r.recommended ? "Recommended" : "Not Recommended"}</span>
                  <span className="ml-auto text-[11px] text-gd-dim">{formatPlaytime(r.playtimeAtReview)}</span>
                </div>
                <p className="line-clamp-6 flex-1 whitespace-pre-line text-[13px] text-gd-muted">{r.body}</p>
                <div className="mt-3 flex items-center gap-2 border-t border-white/5 pt-2 text-[11px] text-gd-dim">
                  <Avatar user={r.author} size={22} />
                  <Link href={`/profile/${r.author.username}`} className="hover:text-white">{r.author.name}</Link> · {timeAgo(r.createdAt)}
                  {r.helpfulCount > 0 && <span className="ml-auto">{r.helpfulCount} found helpful</span>}
                </div>
              </article>
            ))}
          </div>
        ) : (
          <EmptyState title="No reviews yet">Reviews are written on each game&apos;s store page by players.</EmptyState>
        )}
        <Pagination page={result.page} pages={result.pages} hrefFor={(n) => `/community/reviews?sort=${sort}&page=${n}`} />
      </PageContainer>
    </div>
  );
}
