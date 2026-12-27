"use client";
import { Flag } from "lucide-react";
import { DateText, TimeAgo } from "@/components/ui/time";
import Link from "next/link";
import { useState } from "react";
import useSWR from "swr";
import { EmptyState, Skeleton } from "@/components/ui/misc";
import { useToast } from "@/components/providers";
import { api } from "@/lib/api";
import { cn, timeAgo } from "@/lib/format";

type Report = { id: string; targetType: string; targetId: string; reason: string; details: string; status: string; createdAt: string; reporter: string | null; resolution: string | null; target: { text: string; author: string; link: string | null; hidden: boolean } | null };

export function AdminReports() {
  const toast = useToast();
  const [status, setStatus] = useState<"open" | "resolved" | "dismissed">("open");
  const { data, mutate } = useSWR<{ items: Report[] }>(`/api/admin/reports?status=${status}`);
  const resolve = async (r: Report, action: "hide" | "delete" | "dismiss") => {
    if (action === "delete" && !confirm("Permanently delete this content?")) return;
    try {
      await api(`/api/admin/reports/${r.id}`, { body: { action } });
      toast(action === "dismiss" ? "Report dismissed" : "Content removed and report resolved", "success");
      void mutate();
    } catch (e) {
      toast((e as Error).message, "error");
    }
  };
  return (
    <div>
      <h1 className="mb-3 text-[24px] text-white">Community reports</h1>
      <div className="mb-4 flex gap-2">
        {(["open", "resolved", "dismissed"] as const).map((s) => (
          <button key={s} onClick={() => setStatus(s)} aria-pressed={status === s} className={cn("gd-btn min-h-[30px] text-[13px] capitalize", status === s ? "gd-btn-blue" : "gd-btn-dark")}>{s}</button>
        ))}
      </div>
      {!data ? (
        <Skeleton className="h-32 w-full" />
      ) : !data.items.length ? (
        <EmptyState title={status === "open" ? "No open reports" : `No ${status} reports`} icon={<Flag className="h-10 w-10" />}>When players report reviews, posts, screenshots, messages or profiles, they appear here.</EmptyState>
      ) : (
        <ul className="space-y-3">
          {data.items.map((r) => (
            <li key={r.id} className="rounded-[2px] bg-black/25 p-4">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-[12px]">
                <span><span className="rounded-[2px] bg-[#3d4450] px-1.5 py-0.5 uppercase text-white">{r.targetType}</span> <span className="ml-1 text-[#f0c040]">{r.reason}</span></span>
                <span className="text-gd-dim">reported by {r.reporter ?? "deleted user"} · <TimeAgo date={r.createdAt} /></span>
              </div>
              {r.details && <p className="mb-2 text-[13px] text-gd-muted">“{r.details}”</p>}
              {r.target ? (
                <div className="rounded-[2px] bg-black/30 p-3 text-[13px]">
                  <div className="mb-1 text-[11px] text-gd-dim">Content by {r.target.author}{r.target.hidden && " · already hidden"}</div>
                  <p className="line-clamp-6 whitespace-pre-line text-[#c7d5e0]">{r.target.text}</p>
                  {r.target.link && <Link href={r.target.link} className="mt-1 inline-block text-[12px] text-gd-link" target="_blank">View in context</Link>}
                </div>
              ) : (
                <p className="text-[12px] text-gd-dim">The reported content no longer exists.</p>
              )}
              {status === "open" ? (
                <div className="mt-3 flex flex-wrap gap-2">
                  {r.targetType !== "user" && r.targetType !== "message" && <button onClick={() => resolve(r, "hide")} className="gd-btn gd-btn-blue min-h-[30px] text-[13px]">Hide content</button>}
                  {r.targetType === "user" && <button onClick={() => resolve(r, "hide")} className="gd-btn gd-btn-blue min-h-[30px] text-[13px]">Clear bio &amp; make private</button>}
                  {r.targetType !== "user" && <button onClick={() => resolve(r, "delete")} className="gd-btn gd-btn-danger min-h-[30px] text-[13px]">Delete content</button>}
                  <button onClick={() => resolve(r, "dismiss")} className="gd-btn gd-btn-dark min-h-[30px] text-[13px]">Dismiss</button>
                </div>
              ) : (
                <p className="mt-2 text-[12px] text-gd-dim">Resolution: {r.resolution}</p>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
