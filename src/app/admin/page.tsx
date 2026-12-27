import Link from "next/link";
import { AdminQuickActions } from "@/components/admin/admin-quick-actions";
import { formatDate, timeAgo } from "@/lib/format";
import { platformStats, recentJobs } from "@/server/modules/admin";
import { getSetting } from "@/server/modules/catalog/discovery";
import { env } from "@/server/env";

export const metadata = { title: "Overview" };

function Stat({ label, value, sub, href }: { label: string; value: React.ReactNode; sub?: string; href?: string }) {
  const body = (
    <div className="rounded-[2px] bg-black/25 p-4 hover:bg-black/35">
      <div className="text-[11px] uppercase tracking-wider text-gd-dim">{label}</div>
      <div className="mt-1 text-[28px] leading-none text-white">{value}</div>
      {sub && <div className="mt-1 text-[12px] text-gd-muted">{sub}</div>}
    </div>
  );
  return href ? <Link href={href}>{body}</Link> : body;
}

export default async function AdminHome() {
  const [s, jobs, worker] = await Promise.all([platformStats(), recentJobs(8), getSetting<{ at: string; workerId: string } | null>("worker.heartbeat", null)]);
  const workerAlive = worker && Date.now() - new Date(worker.at).getTime() < 3 * 60_000;
  return (
    <div className="space-y-6">
      <h1 className="text-[24px] text-white">Platform overview</h1>
      {!workerAlive && (
        <p className="rounded-[2px] bg-[#4a3a12]/60 px-3 py-2 text-[13px] text-[#f0d080]">
          The background worker hasn&apos;t checked in {worker ? `since ${timeAgo(worker.at)}` : "yet"}. Queued sync, install and capture jobs won&apos;t run until it&apos;s started with <code className="gd-kbd">npm run worker</code>.
        </p>
      )}
      {!env.githubToken && <p className="rounded-[2px] bg-[#1a3a52]/60 px-3 py-2 text-[13px] text-[#a8cbe6]">No <code className="gd-kbd">GITHUB_TOKEN</code> is configured, so GitHub limits discovery to 60 API requests per hour.</p>}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Published games" value={s.byStatus.approved ?? 0} sub={`${s.games} repositories tracked`} href="/admin/review?status=approved" />
        <Stat label="Awaiting review" value={s.byStatus.pending_review ?? 0} sub={`${s.byStatus.discovered ?? 0} need attention`} href="/admin/review" />
        <Stat label="Players" value={s.users} sub={`${s.newUsers} new this week · ${s.online} online`} />
        <Stat label="Play this week" value={`${s.playHours7} h`} sub={`${s.sessions7} sessions`} />
        <Stat label="Reviews" value={s.reviews} />
        <Stat label="Discussions" value={s.discussions} />
        <Stat label="Open reports" value={s.openReports} href="/admin/reports" />
        <Stat label="Jobs queued" value={s.queuedJobs} sub={`${s.failedJobs7} failed this week`} href="/admin/jobs" />
      </div>
      <AdminQuickActions />
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-[2px] bg-black/25 p-4">
          <h2 className="mb-2 text-[15px] text-white">Most played this week</h2>
          {s.topGames.length ? (
            <ol className="space-y-1 text-[13px]">
              {s.topGames.map((g, i) => (
                <li key={g.slug} className="flex justify-between"><Link href={`/game/${g.slug}`} className="text-[#c7d5e0] hover:text-white">{i + 1}. {g.title}</Link><span className="text-gd-muted">{Math.round(g.seconds / 60)} min · {g.sessions} sessions</span></li>
              ))}
            </ol>
          ) : (
            <p className="text-[13px] text-gd-muted">No play sessions this week.</p>
          )}
        </section>
        <section className="rounded-[2px] bg-black/25 p-4">
          <div className="mb-2 flex items-center justify-between"><h2 className="text-[15px] text-white">Recent jobs</h2><Link href="/admin/jobs" className="text-[12px] text-gd-link">All jobs</Link></div>
          <ul className="space-y-1 text-[13px]">
            {jobs.map((j) => (
              <li key={j.id} className="flex justify-between gap-2">
                <span className="truncate text-[#c7d5e0]">{j.type.replace("_", " ")}</span>
                <span className={j.status === "failed" ? "text-[#ff8f6b]" : j.status === "succeeded" ? "text-[#a4d007]" : "text-gd-muted"}>{j.status} · {timeAgo(j.finishedAt ?? j.createdAt)}</span>
              </li>
            ))}
            {!jobs.length && <li className="text-gd-muted">No jobs yet.</li>}
          </ul>
        </section>
      </div>
      <p className="text-[11px] text-gd-dim">Generated {formatDate(new Date(), { hour: "numeric", minute: "2-digit", month: "short", day: "numeric" })}</p>
    </div>
  );
}
