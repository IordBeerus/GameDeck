"use client";
import { RefreshCw, Search, Sparkles, X } from "lucide-react";
import { DateText, TimeAgo } from "@/components/ui/time";
import { useEffect, useState } from "react";
import useSWR from "swr";
import { Skeleton } from "@/components/ui/misc";
import { useToast } from "@/components/providers";
import { api } from "@/lib/api";
import { cn, formatDate, timeAgo } from "@/lib/format";

type Job = { id: string; type: string; status: string; payload: Record<string, unknown>; result: Record<string, unknown> | null; log: string; error: string | null; attempts: number; maxAttempts: number; progress: number; runAt: string; startedAt: string | null; finishedAt: string | null; createdAt: string };
type Schedule = { enabled: boolean; discoverEveryHours: number; refreshEveryHours: number; lastEnqueued: Record<string, string>; worker: { at: string; workerId: string } | null; lastDiscovery: { at: string; stats: Record<string, number> } | null; githubToken: boolean };
type Rate = { ok: boolean; tokenConfigured: boolean; core?: { limit: number; remaining: number; reset: number }; search?: { limit: number; remaining: number; reset: number }; error?: string };

const STATUS_COLOR: Record<string, string> = { queued: "text-gd-muted", running: "text-gd-link", succeeded: "text-[#a4d007]", failed: "text-[#ff8f6b]", cancelled: "text-gd-dim" };

export function AdminJobs() {
  const toast = useToast();
  const { data: jobs, mutate } = useSWR<{ items: Job[] }>("/api/admin/jobs", { refreshInterval: 3000 });
  const { data: schedule, mutate: mutateSchedule } = useSWR<Schedule>("/api/admin/schedule");
  const { data: rate, mutate: mutateRate } = useSWR<Rate>("/api/admin/github", { revalidateOnFocus: false });
  const [form, setForm] = useState<{ enabled: boolean; discoverEveryHours: number; refreshEveryHours: number } | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => {
    if (schedule && !form) setForm({ enabled: schedule.enabled, discoverEveryHours: schedule.discoverEveryHours, refreshEveryHours: schedule.refreshEveryHours });
  }, [schedule, form]);

  const enqueue = async (type: string, label: string) => {
    try {
      await api("/api/admin/jobs", { body: { type } });
      toast(`${label} queued`, "success");
      void mutate();
    } catch (e) {
      toast((e as Error).message, "error");
    }
  };
  const jobAction = async (id: string, action: "cancel" | "retry") => {
    await api(`/api/admin/jobs/${id}`, { body: { action } });
    void mutate();
  };
  const workerAlive = schedule?.worker && Date.now() - new Date(schedule.worker.at).getTime() < 3 * 60_000;

  return (
    <div className="space-y-5">
      <h1 className="text-[24px] text-white">Catalog synchronization</h1>
      <div className="grid gap-4 lg:grid-cols-3">
        <section className="rounded-[2px] bg-black/25 p-4">
          <h2 className="mb-2 text-[15px] text-white">Worker</h2>
          <p className={cn("text-[13px]", workerAlive ? "text-[#a4d007]" : "text-[#f0c040]")}>{workerAlive ? "Running" : "Not running"}</p>
          <p className="text-[12px] text-gd-dim">{schedule?.worker ? <>Last heartbeat <TimeAgo date={schedule.worker.at} /> ({schedule.worker.workerId})</> : "Start it with npm run worker"}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button onClick={() => enqueue("discover", "Discovery")} className="gd-btn gd-btn-blue min-h-[30px] text-[13px]"><Search className="h-4 w-4" /> Discover</button>
            <button onClick={() => enqueue("refresh_all", "Refresh")} className="gd-btn gd-btn-soft min-h-[30px] text-[13px]"><RefreshCw className="h-4 w-4" /> Refresh all</button>
            <button onClick={() => enqueue("check_updates", "Update check")} className="gd-btn gd-btn-soft min-h-[30px] text-[13px]"><Sparkles className="h-4 w-4" /> Updates</button>
          </div>
        </section>
        <section className="rounded-[2px] bg-black/25 p-4">
          <div className="mb-2 flex items-center justify-between"><h2 className="text-[15px] text-white">GitHub API</h2><button onClick={() => mutateRate()} className="text-[12px] text-gd-link">Check</button></div>
          {!rate ? <Skeleton className="h-12 w-full" /> : rate.ok ? (
            <div className="space-y-1 text-[13px]">
              <div className="flex justify-between"><span className="text-gd-muted">Core</span><span className="text-white">{rate.core?.remaining} / {rate.core?.limit}</span></div>
              <div className="flex justify-between"><span className="text-gd-muted">Search</span><span className="text-white">{rate.search?.remaining} / {rate.search?.limit}</span></div>
              <p className="text-[11px] text-gd-dim">{rate.tokenConfigured ? "Authenticated with GITHUB_TOKEN." : "Unauthenticated — add GITHUB_TOKEN for 5,000 requests/hour."} Resets {rate.core ? formatDate(new Date(rate.core.reset * 1000), { hour: "numeric", minute: "2-digit" }) : ""}.</p>
            </div>
          ) : <p className="text-[12px] text-[#ff8f6b]">GitHub is unreachable: {rate.error}</p>}
          {schedule?.lastDiscovery && <p className="mt-2 text-[11px] text-gd-dim">Last discovery <TimeAgo date={schedule.lastDiscovery.at} />: {Object.entries(schedule.lastDiscovery.stats).map(([k, v]) => `${k} ${v}`).join(", ")}</p>}
        </section>
        <section className="rounded-[2px] bg-black/25 p-4">
          <h2 className="mb-2 text-[15px] text-white">Schedule</h2>
          {form && (
            <form
              className="space-y-2 text-[13px]"
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  await api("/api/admin/schedule", { method: "PUT", body: form });
                  toast("Schedule saved", "success");
                  void mutateSchedule();
                } catch (err) {
                  toast((err as Error).message, "error");
                }
              }}
            >
              <label className="flex items-center gap-2 text-[#c7d5e0]"><input type="checkbox" checked={form.enabled} onChange={(e) => setForm({ ...form, enabled: e.target.checked })} className="accent-[#66c0f4]" /> Run automatically</label>
              <label className="flex items-center justify-between gap-2 text-gd-muted">Discover every <span><input type="number" min={1} value={form.discoverEveryHours} onChange={(e) => setForm({ ...form, discoverEveryHours: Number(e.target.value) })} className="gd-input w-20 py-1" /> h</span></label>
              <label className="flex items-center justify-between gap-2 text-gd-muted">Refresh every <span><input type="number" min={1} value={form.refreshEveryHours} onChange={(e) => setForm({ ...form, refreshEveryHours: Number(e.target.value) })} className="gd-input w-20 py-1" /> h</span></label>
              <button className="gd-btn gd-btn-blue min-h-[28px] text-[12px]">Save schedule</button>
              {schedule?.lastEnqueued && <p className="text-[11px] text-gd-dim">Last scheduled: discover <TimeAgo date={schedule.lastEnqueued.discover} />, refresh <TimeAgo date={schedule.lastEnqueued.refresh} /></p>}
            </form>
          )}
        </section>
      </div>

      <section className="rounded-[2px] bg-black/25">
        <h2 className="border-b border-white/5 px-4 py-3 text-[15px] text-white">Jobs</h2>
        {!jobs ? <div className="p-4"><Skeleton className="h-24 w-full" /></div> : (
          <ul className="divide-y divide-white/5">
            {jobs.items.map((j) => (
              <li key={j.id} className="px-4 py-2 text-[13px]">
                <div className="flex flex-wrap items-center gap-3">
                  <button onClick={() => setOpen(open === j.id ? null : j.id)} className="min-w-0 flex-1 text-left" aria-expanded={open === j.id}>
                    <span className="text-white">{j.type.replace(/_/g, " ")}</span>
                    {typeof j.payload.fullName === "string" && <span className="text-gd-dim"> · {j.payload.fullName}</span>}
                    <span className="block text-[11px] text-gd-dim">created <TimeAgo date={j.createdAt} />{j.finishedAt ? <> · finished <TimeAgo date={j.finishedAt} /></> : j.status === "queued" ? <> · runs <DateText date={j.runAt} opts={{ hour: "numeric", minute: "2-digit" }} /></> : ""} · attempt {j.attempts}/{j.maxAttempts}</span>
                  </button>
                  {j.status === "running" && <div className="h-1.5 w-24 overflow-hidden rounded-full bg-white/10"><div className="h-full bg-gd-link" style={{ width: `${Math.max(5, j.progress)}%` }} /></div>}
                  <span className={cn("w-20 text-right", STATUS_COLOR[j.status])}>{j.status}</span>
                  {j.status === "queued" && <button onClick={() => jobAction(j.id, "cancel")} className="rounded-[2px] p-1 text-gd-dim hover:text-white" aria-label="Cancel job"><X className="h-4 w-4" /></button>}
                  {(j.status === "failed" || j.status === "cancelled") && <button onClick={() => jobAction(j.id, "retry")} className="text-[12px] text-gd-link hover:text-white">Retry</button>}
                </div>
                {open === j.id && (
                  <div className="mt-2 space-y-2">
                    {j.error && <p className="rounded-[2px] bg-[#4a1d12]/60 px-2 py-1 text-[12px] text-[#ffc8b5]">{j.error}</p>}
                    {j.log ? <pre className="max-h-64 overflow-auto whitespace-pre-wrap rounded-[2px] bg-black/40 p-2 text-[11px] text-gd-muted">{j.log}</pre> : <p className="text-[12px] text-gd-dim">No log output.</p>}
                    {j.result && <pre className="max-h-40 overflow-auto rounded-[2px] bg-black/40 p-2 text-[11px] text-gd-muted">{JSON.stringify(j.result, null, 2)}</pre>}
                  </div>
                )}
              </li>
            ))}
            {!jobs.items.length && <li className="p-4 text-[13px] text-gd-muted">No jobs yet.</li>}
          </ul>
        )}
      </section>
    </div>
  );
}
