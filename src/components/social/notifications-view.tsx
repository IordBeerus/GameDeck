"use client";
import { Bell, CheckCheck, Gamepad2, Heart, MessageSquare, Sparkles, ThumbsUp, UserPlus } from "lucide-react";
import { DateText, TimeAgo } from "@/components/ui/time";
import Link from "next/link";
import { useState } from "react";
import useSWR, { useSWRConfig } from "swr";
import { EmptyState, Skeleton } from "@/components/ui/misc";
import { api } from "@/lib/api";
import { cn, timeAgo } from "@/lib/format";

type N = { id: string; type: string; title: string; body: string; link: string | null; readAt: string | null; createdAt: string };
const ICON: Record<string, typeof Bell> = { friend_request: UserPlus, friend_accepted: UserPlus, message: MessageSquare, reply: MessageSquare, review_vote: ThumbsUp, game_playable: Heart, game_update: Sparkles, report_resolved: CheckCheck };

export function NotificationsView() {
  const { mutate: globalMutate } = useSWRConfig();
  const [extra, setExtra] = useState<N[]>([]);
  const [done, setDone] = useState(false);
  const { data, mutate, isLoading } = useSWR<{ items: N[] }>("/api/notifications", { refreshInterval: 30_000 });
  const items = [...(data?.items ?? []), ...extra];
  const markAll = async () => {
    await api("/api/notifications/read", { body: {} });
    await mutate();
    void globalMutate("/api/me/counts");
  };
  const open = async (n: N) => {
    if (!n.readAt) {
      await api("/api/notifications/read", { body: { ids: [n.id] } }).catch(() => {});
      void globalMutate("/api/me/counts");
    }
  };
  const loadMore = async () => {
    const last = items[items.length - 1];
    if (!last) return;
    const r = await api<{ items: N[] }>(`/api/notifications?before=${encodeURIComponent(last.createdAt)}`);
    setExtra((e) => [...e, ...r.items]);
    if (r.items.length < 30) setDone(true);
  };
  return (
    <section aria-labelledby="notif-title">
      <div className="mb-4 flex items-center justify-between">
        <h1 id="notif-title" className="font-[family-name:var(--font-display)] text-[26px] uppercase tracking-wide text-white">Notifications</h1>
        <button onClick={markAll} disabled={!items.some((i) => !i.readAt)} className="gd-btn gd-btn-dark min-h-[30px] text-[13px]"><CheckCheck className="h-4 w-4" /> Mark all as read</button>
      </div>
      {isLoading && !data ? (
        <div className="space-y-2">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-16 w-full" />)}</div>
      ) : !items.length ? (
        <EmptyState title="You're all caught up" icon={<Bell className="h-10 w-10" />}>Friend requests, replies, messages and game updates will appear here.</EmptyState>
      ) : (
        <ul className="space-y-1.5">
          {items.map((n) => {
            const Icon = ICON[n.type] ?? Gamepad2;
            const body = (
              <div className={cn("flex gap-3 rounded-[2px] p-3", n.readAt ? "bg-black/20" : "bg-[#1a3a52]/70")}>
                <Icon className={cn("mt-0.5 h-5 w-5 shrink-0", n.readAt ? "text-gd-dim" : "text-gd-link")} aria-hidden />
                <div className="min-w-0 flex-1">
                  <div className={cn("text-[14px]", n.readAt ? "text-[#c7d5e0]" : "text-white")}>{n.title}</div>
                  {n.body && <div className="truncate text-[13px] text-gd-muted">{n.body}</div>}
                </div>
                <span className="shrink-0 text-[11px] text-gd-dim"><TimeAgo date={n.createdAt} /></span>
                {!n.readAt && <span className="sr-only">Unread</span>}
              </div>
            );
            return <li key={n.id}>{n.link ? <Link href={n.link} onClick={() => open(n)} className="block hover:brightness-125">{body}</Link> : <button onClick={() => open(n)} className="block w-full text-left">{body}</button>}</li>;
          })}
        </ul>
      )}
      {items.length >= 30 && !done && <button onClick={loadMore} className="gd-btn gd-btn-dark mx-auto mt-4 flex">Load older notifications</button>}
    </section>
  );
}
