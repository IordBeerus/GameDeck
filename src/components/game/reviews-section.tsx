"use client";
import { ThumbsDown, ThumbsUp, Trash2 } from "lucide-react";
import { DateText, TimeAgo } from "@/components/ui/time";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import useSWR from "swr";
import { ReportButton } from "@/components/community/report-button";
import { Avatar } from "@/components/ui/avatar";
import { EmptyState, Skeleton } from "@/components/ui/misc";
import { ReviewBadge } from "@/components/ui/review-badge";
import { useToast, useViewer } from "@/components/providers";
import { api } from "@/lib/api";
import { cn, formatDate, formatPlaytime, reviewSummary } from "@/lib/format";

type Review = {
  id: string;
  recommended: boolean;
  body: string;
  playtimeAtReview: number;
  helpfulCount: number;
  unhelpfulCount: number;
  createdAt: string;
  updatedAt: string;
  author: { id: string; username: string; name: string; image: string | null };
  myVote: boolean | null;
};
type Page = { items: Review[]; total: number; page: number; pages: number };

export function ReviewsSection({ gameId, gameTitle, positive, total, inLibrary }: { gameId: string; gameTitle: string; positive: number; total: number; inLibrary: boolean }) {
  const viewer = useViewer();
  const pathname = usePathname();
  const toast = useToast();
  const [sort, setSort] = useState<"helpful" | "recent">("helpful");
  const [filter, setFilter] = useState<"all" | "positive" | "negative">("all");
  const [page, setPage] = useState(1);
  const key = `/api/reviews?gameId=${gameId}&sort=${sort}&filter=${filter}&page=${page}`;
  const { data, mutate, isLoading } = useSWR<Page>(key);
  const mine = useSWR<Page>(viewer ? `/api/reviews?gameId=${gameId}&userId=${viewer.id}` : null);
  const myReview = mine.data?.items[0] ?? null;
  const [editing, setEditing] = useState(false);
  const [recommended, setRecommended] = useState<boolean | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const summary = reviewSummary(positive, total);

  const startEdit = () => {
    setRecommended(myReview?.recommended ?? null);
    setText(myReview?.body ?? "");
    setEditing(true);
  };
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (recommended === null) return toast("Choose whether you recommend this game.", "error");
    setBusy(true);
    try {
      await api("/api/reviews", { body: { gameId, recommended, body: text } });
      toast(myReview ? "Review updated" : "Review posted", "success");
      setEditing(false);
      await Promise.all([mutate(), mine.mutate()]);
    } catch (err) {
      toast((err as Error).message, "error");
    } finally {
      setBusy(false);
    }
  };
  const remove = async (id: string) => {
    if (!confirm("Delete your review?")) return;
    await api(`/api/reviews/${id}`, { method: "DELETE" });
    toast("Review deleted", "success");
    await Promise.all([mutate(), mine.mutate()]);
  };
  const vote = async (r: Review, helpful: boolean) => {
    if (!viewer) return toast("Sign in to vote on reviews.", "info");
    const next = r.myVote === helpful ? null : helpful;
    try {
      await api(`/api/reviews/${r.id}/vote`, { body: { helpful: next } });
      await mutate();
    } catch (err) {
      toast((err as Error).message, "error");
    }
  };

  return (
    <section id="reviews" aria-labelledby="reviews-title" className="scroll-mt-20">
      <h2 id="reviews-title" className="gd-section-title mb-2 border-b border-[#66c0f4]/20 pb-1">Customer reviews for {gameTitle}</h2>
      <div className="mb-3 flex flex-wrap items-center gap-x-6 gap-y-2 rounded-[2px] bg-black/20 p-3 text-[13px]">
        <div>
          <div className="text-[11px] uppercase text-gd-dim">Overall reviews</div>
          <ReviewBadge positive={positive} total={total} className="text-[16px]" />
        </div>
        {summary.pct !== null && (
          <div className="min-w-[160px] flex-1">
            <div className="h-2 overflow-hidden rounded-full bg-[#a34c25]/60" aria-hidden>
              <div className="h-full bg-gd-pos" style={{ width: `${summary.pct}%` }} />
            </div>
            <div className="mt-1 text-[11px] text-gd-dim">{summary.pct}% positive of {total} GameDeck review{total === 1 ? "" : "s"}</div>
          </div>
        )}
        <div className="ml-auto flex flex-wrap gap-2">
          <select aria-label="Filter reviews" value={filter} onChange={(e) => { setFilter(e.target.value as "all"); setPage(1); }} className="rounded-[2px] border border-[#2a3542] bg-[#1b2838] px-2 py-1 text-[12px] text-white">
            <option value="all">All reviews</option>
            <option value="positive">Positive only</option>
            <option value="negative">Negative only</option>
          </select>
          <select aria-label="Sort reviews" value={sort} onChange={(e) => { setSort(e.target.value as "helpful"); setPage(1); }} className="rounded-[2px] border border-[#2a3542] bg-[#1b2838] px-2 py-1 text-[12px] text-white">
            <option value="helpful">Most helpful</option>
            <option value="recent">Most recent</option>
          </select>
        </div>
      </div>

      {/* write / edit */}
      {viewer ? (
        editing || (!myReview && !mine.isLoading) ? (
          <form onSubmit={submit} className="mb-4 rounded-[2px] bg-gradient-to-r from-[#1f3b54] to-[#16202d] p-4">
            <h3 className="mb-1 text-[15px] text-white">{myReview ? "Edit your review" : `Write a review for ${gameTitle}`}</h3>
            <p className="mb-3 text-[12px] text-gd-muted">{inLibrary ? "Describe what you liked or disliked about this game." : "Tip: add the game to your library and play it so your playtime shows with your review."}</p>
            <textarea value={text} onChange={(e) => setText(e.target.value)} rows={4} minLength={10} maxLength={8000} required className="gd-input mb-3" aria-label="Review text" placeholder="What did you think?" />
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[12px] text-gd-muted">Do you recommend this game?</span>
              <button type="button" aria-pressed={recommended === true} onClick={() => setRecommended(true)} className={cn("gd-btn min-h-[30px]", recommended === true ? "gd-btn-blue" : "gd-btn-soft")}>
                <ThumbsUp className="h-4 w-4" /> Yes
              </button>
              <button type="button" aria-pressed={recommended === false} onClick={() => setRecommended(false)} className={cn("gd-btn min-h-[30px]", recommended === false ? "gd-btn-blue" : "gd-btn-soft")}>
                <ThumbsDown className="h-4 w-4" /> No
              </button>
              <div className="ml-auto flex gap-2">
                {myReview && <button type="button" onClick={() => setEditing(false)} className="gd-btn gd-btn-dark min-h-[30px]">Cancel</button>}
                <button disabled={busy} className="gd-btn gd-btn-green min-h-[30px]">{myReview ? "Save review" : "Post review"}</button>
              </div>
            </div>
          </form>
        ) : myReview ? (
          <div className="mb-4 flex items-center justify-between rounded-[2px] bg-[#1f3b54]/60 px-4 py-3 text-[13px]">
            <span>
              You reviewed this game on <DateText date={myReview.createdAt} /> — <span className={myReview.recommended ? "text-gd-pos" : "text-gd-neg"}>{myReview.recommended ? "Recommended" : "Not recommended"}</span>
            </span>
            <button onClick={startEdit} className="gd-btn gd-btn-soft min-h-[28px]">Edit review</button>
          </div>
        ) : null
      ) : (
        <p className="mb-4 rounded-[2px] bg-black/20 px-4 py-3 text-[13px] text-gd-muted">
          <Link href={`/login?next=${encodeURIComponent(`${pathname}#reviews`)}`} className="gd-link">Sign in</Link> to write a review or vote on reviews.
        </p>
      )}

      {isLoading && !data ? (
        <div className="space-y-2">
          {[0, 1].map((i) => <Skeleton key={i} className="h-28 w-full" />)}
        </div>
      ) : !data?.items.length ? (
        <EmptyState title="No reviews yet">{filter === "all" ? "Be the first to share what you think of this game." : "No reviews match this filter."}</EmptyState>
      ) : (
        <div className="flex flex-col gap-3">
          {data.items.map((r) => (
            <article key={r.id} className="flex flex-col gap-3 rounded-[2px] bg-[#16202d] p-3 sm:flex-row">
              <Link href={`/profile/${r.author.username}`} className="flex shrink-0 items-start gap-2 sm:w-[170px]">
                <Avatar user={r.author} size={34} />
                <span className="min-w-0">
                  <span className="block truncate text-[13px] text-[#c1dbf4] hover:text-white">{r.author.name}</span>
                  <span className="block text-[11px] text-gd-dim">@{r.author.username}</span>
                </span>
              </Link>
              <div className="min-w-0 flex-1">
                <div className={cn("mb-2 flex items-center gap-3 rounded-[2px] p-2", r.recommended ? "bg-[#66c0f4]/10" : "bg-[#a34c25]/15")}>
                  {r.recommended ? <ThumbsUp className="h-7 w-7 text-gd-pos" /> : <ThumbsDown className="h-7 w-7 text-gd-neg" />}
                  <div>
                    <div className="text-[15px] text-white">{r.recommended ? "Recommended" : "Not Recommended"}</div>
                    <div className="text-[11px] text-gd-dim">{formatPlaytime(r.playtimeAtReview)} on record</div>
                  </div>
                </div>
                <div className="mb-1 text-[11px] uppercase text-gd-dim">Posted <DateText date={r.createdAt} />{r.updatedAt !== r.createdAt ? " · edited" : ""}</div>
                <p className="whitespace-pre-line text-[13px] leading-relaxed text-[#acb2b8]">{r.body}</p>
                <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-white/5 pt-2 text-[12px] text-gd-muted">
                  <span>Was this review helpful?</span>
                  <button onClick={() => vote(r, true)} aria-pressed={r.myVote === true} disabled={r.author.id === viewer?.id} className={cn("gd-btn min-h-[24px] px-2 text-[12px]", r.myVote === true ? "gd-btn-blue" : "gd-btn-soft")}>
                    <ThumbsUp className="h-3 w-3" /> Yes
                  </button>
                  <button onClick={() => vote(r, false)} aria-pressed={r.myVote === false} disabled={r.author.id === viewer?.id} className={cn("gd-btn min-h-[24px] px-2 text-[12px]", r.myVote === false ? "gd-btn-blue" : "gd-btn-soft")}>
                    <ThumbsDown className="h-3 w-3" /> No
                  </button>
                  {r.helpfulCount > 0 && <span className="text-gd-dim">{r.helpfulCount} {r.helpfulCount === 1 ? "person" : "people"} found this helpful</span>}
                  <span className="ml-auto flex items-center gap-3">
                    {(r.author.id === viewer?.id || viewer?.role === "admin") && (
                      <button onClick={() => remove(r.id)} className="inline-flex items-center gap-1 text-[11px] text-gd-dim hover:text-white"><Trash2 className="h-3 w-3" /> Delete</button>
                    )}
                    {r.author.id !== viewer?.id && <ReportButton targetType="review" targetId={r.id} />}
                  </span>
                </div>
              </div>
            </article>
          ))}
          {data.pages > 1 && (
            <div className="flex items-center justify-center gap-2 text-[13px]">
              <button disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="gd-btn gd-btn-dark min-h-[28px]">Previous</button>
              <span className="text-gd-muted">Page {data.page} of {data.pages}</span>
              <button disabled={page >= data.pages} onClick={() => setPage((p) => p + 1)} className="gd-btn gd-btn-dark min-h-[28px]">Next</button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
