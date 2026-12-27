import { CheckCircle2, CircleAlert } from "lucide-react";
import Link from "next/link";
import { Pagination } from "@/components/ui/misc";
import { cn, formatNumber, PLATFORM_LABEL, timeAgo } from "@/lib/format";
import { reviewQueue } from "@/server/modules/admin";
import { recentSubmissions } from "@/server/modules/submissions";

export const metadata = { title: "Review queue" };

const STATUSES = [
  { id: "pending_review", label: "Pending review" },
  { id: "discovered", label: "Needs attention" },
  { id: "approved", label: "Published" },
  { id: "rejected", label: "Rejected" },
  { id: "delisted", label: "Delisted" },
  { id: "all", label: "All" },
] as const;

export default async function ReviewPage({ searchParams }: { searchParams: Promise<{ status?: string; q?: string; page?: string }> }) {
  const p = await searchParams;
  const status = (STATUSES.find((s) => s.id === p.status)?.id ?? "pending_review") as (typeof STATUSES)[number]["id"];
  const [data, submissions] = await Promise.all([reviewQueue(status, { q: p.q, page: Number(p.page ?? 1) }), recentSubmissions(20)]);
  return (
    <div>
      <h1 className="mb-1 text-[24px] text-white">Games</h1>
      <p className="mb-4 text-[13px] text-gd-muted">Discovered repositories stay out of the store until an administrator confirms the license, the build passes its launch test, and the game is approved.</p>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        {STATUSES.map((s) => (
          <Link key={s.id} href={`/admin/review?status=${s.id}`} aria-current={s.id === status ? "page" : undefined} className={cn("gd-btn min-h-[30px] text-[13px]", s.id === status ? "gd-btn-blue" : "gd-btn-dark")}>{s.label}</Link>
        ))}
        <form className="ml-auto"><input type="hidden" name="status" value={status} /><input name="q" defaultValue={p.q} placeholder="Search title or repo" aria-label="Search games" className="gd-input w-[220px] py-1.5" /></form>
      </div>
      {data.items.length ? (
        <div className="overflow-x-auto rounded-[2px] bg-black/25">
          <table className="w-full min-w-[820px] text-left text-[13px]">
            <thead className="text-[11px] uppercase tracking-wider text-gd-dim">
              <tr className="border-b border-white/5"><th className="px-3 py-2 font-normal">Game</th><th className="px-3 py-2 font-normal">Type</th><th className="px-3 py-2 font-normal">License</th><th className="px-3 py-2 font-normal">Build</th><th className="px-3 py-2 font-normal">Readiness</th><th className="px-3 py-2 font-normal">Stars</th><th className="px-3 py-2 font-normal">Synced</th></tr>
            </thead>
            <tbody>
              {data.items.map(({ game, repo, readiness }) => {
                const ok = readiness.filter((r) => r.ok).length;
                return (
                  <tr key={game.id} className="border-b border-white/5 hover:bg-white/5">
                    <td className="px-3 py-2"><Link href={`/admin/games/${game.id}`} className="text-white hover:text-gd-link">{game.title}</Link><div className="text-[11px] text-gd-dim">{repo.fullName}</div></td>
                    <td className="px-3 py-2 text-gd-muted">{game.adapter === "none" ? <span className="text-gd-dim">Unsupported</span> : PLATFORM_LABEL[game.platform]}</td>
                    <td className="px-3 py-2">{repo.licenseCheck?.permitsRedistribution ? <span className="text-[#a4d007]">{repo.licenseSpdx}</span> : <span className="text-[#ff8f6b]">{repo.licenseSpdx ?? "None"}</span>}{game.licenseApproved && <CheckCircle2 className="ml-1 inline h-3.5 w-3.5 text-[#a4d007]" aria-label="License approved" />}</td>
                    <td className="px-3 py-2 text-gd-muted">{game.adapter === "none" ? "—" : game.launchStatus === "ok" ? <span className="text-[#a4d007]">Launch OK</span> : game.launchStatus === "failed" ? <span className="text-[#ff8f6b]">Failed</span> : game.currentVersionId ? "Not tested" : "Not installed"}</td>
                    <td className="px-3 py-2"><span className={ok === readiness.length ? "text-[#a4d007]" : "text-[#f0c040]"}>{ok === readiness.length ? <CheckCircle2 className="mr-1 inline h-3.5 w-3.5" /> : <CircleAlert className="mr-1 inline h-3.5 w-3.5" />}{ok}/{readiness.length}</span></td>
                    <td className="px-3 py-2 text-gd-muted">{formatNumber(repo.stars)}</td>
                    <td className="px-3 py-2 text-gd-dim">{timeAgo(repo.lastSyncedAt)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="rounded-[2px] bg-black/25 p-6 text-center text-[13px] text-gd-muted">No games in this state. Run a discovery from the overview to find more.</p>
      )}
      <Pagination page={data.page} pages={data.pages} hrefFor={(n) => `/admin/review?status=${status}${p.q ? `&q=${encodeURIComponent(p.q)}` : ""}&page=${n}`} />

      <section className="mt-8">
        <h2 className="gd-section-title mb-2">Submitted by players</h2>
        {submissions.length === 0 ? (
          <p className="rounded-[2px] bg-black/25 p-4 text-[13px] text-gd-muted">No submissions yet. Signed-in players can suggest games at /submit.</p>
        ) : (
          <div className="overflow-x-auto rounded-[2px] bg-black/25">
            <table className="w-full min-w-[720px] text-left text-[13px]">
              <thead className="text-[11px] uppercase tracking-wider text-gd-dim">
                <tr className="border-b border-white/5"><th className="px-3 py-2 font-normal">Repository</th><th className="px-3 py-2 font-normal">By</th><th className="px-3 py-2 font-normal">Status</th><th className="px-3 py-2 font-normal">Note</th><th className="px-3 py-2 font-normal">When</th></tr>
              </thead>
              <tbody>
                {submissions.map((s) => (
                  <tr key={s.id} className="border-b border-white/5 align-top">
                    <td className="px-3 py-2">{s.gameId ? <Link href={`/admin/games/${s.gameId}`} className="text-white hover:text-gd-link">{s.gameTitle}</Link> : <span className="text-white">{s.repoFullName}</span>}<div className="text-[11px] text-gd-dim">{s.repoFullName}</div></td>
                    <td className="px-3 py-2 text-gd-muted">@{s.username}</td>
                    <td className="px-3 py-2 text-gd-muted">{s.status.replace("_", " ")}{s.message && <div className="max-w-[260px] text-[11px] text-gd-dim">{s.message}</div>}</td>
                    <td className="max-w-[260px] px-3 py-2 text-gd-muted">{s.note || "—"}</td>
                    <td className="px-3 py-2 text-gd-dim">{timeAgo(s.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
