"use client";
import { ArrowLeft, MessageSquare, Send } from "lucide-react";
import { DateText, TimeAgo } from "@/components/ui/time";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import useSWR, { useSWRConfig } from "swr";
import { ReportButton } from "@/components/community/report-button";
import { Avatar } from "@/components/ui/avatar";
import { EmptyState, Skeleton } from "@/components/ui/misc";
import { useToast } from "@/components/providers";
import { api } from "@/lib/api";
import { cn, timeAgo } from "@/lib/format";

type Conversation = { user: { id: string; username: string; name: string; image: string | null }; online: boolean; lastAt: string; lastBody: string; fromMe: boolean; unread: number };
type Msg = { id: string; body: string; fromMe: boolean; createdAt: string; readAt: string | null };
type Thread = { user: { id: string; username: string; name: string; image: string | null; online: boolean }; messages: Msg[]; canMessage: { ok: boolean; reason: string | null } };

export function MessagesView({ username }: { username: string | null }) {
  const { data: convos } = useSWR<{ items: Conversation[] }>("/api/messages", { refreshInterval: 10_000 });
  return (
    <div className="flex h-[calc(100vh-150px)] min-h-[480px] overflow-hidden rounded-[2px] bg-black/25">
      <aside className={cn("w-full shrink-0 flex-col border-r border-black/40 md:flex md:w-[300px]", username ? "hidden" : "flex")} aria-label="Conversations">
        <h1 className="border-b border-black/30 px-4 py-3 text-[15px] font-bold uppercase tracking-wider text-white">Messages</h1>
        <ul className="flex-1 overflow-y-auto">
          {!convos ? (
            [0, 1, 2].map((i) => <li key={i} className="p-3"><Skeleton className="h-10 w-full" /></li>)
          ) : convos.items.length ? (
            convos.items.map((c) => (
              <li key={c.user.id}>
                <Link href={`/messages/${c.user.username}`} aria-current={username === c.user.username ? "page" : undefined} className={cn("flex items-center gap-3 px-3 py-2.5 hover:bg-white/5", username === c.user.username && "bg-[#3d4450]")}>
                  <Avatar user={c.user} size={36} online={c.online} />
                  <span className="min-w-0 flex-1">
                    <span className="flex justify-between gap-2"><span className="truncate text-[14px] text-white">{c.user.name}</span><span className="shrink-0 text-[11px] text-gd-dim"><TimeAgo date={c.lastAt} /></span></span>
                    <span className={cn("block truncate text-[12px]", c.unread ? "text-white" : "text-gd-muted")}>{c.fromMe && "You: "}{c.lastBody}</span>
                  </span>
                  {c.unread > 0 && <span className="rounded-full bg-[#5c7e10] px-1.5 text-[10px] font-bold text-white">{c.unread}</span>}
                </Link>
              </li>
            ))
          ) : (
            <li className="p-4 text-[13px] text-gd-muted">No conversations yet. Message a friend from the <Link href="/friends" className="gd-link">Friends</Link> page.</li>
          )}
        </ul>
      </aside>
      <section className={cn("min-w-0 flex-1 flex-col", username ? "flex" : "hidden md:flex")} aria-label="Conversation">
        {username ? <ThreadView username={username} /> : <div className="m-auto"><EmptyState title="Select a conversation" icon={<MessageSquare className="h-10 w-10" />}>Direct messages are private between you and the other player.</EmptyState></div>}
      </section>
    </div>
  );
}

function ThreadView({ username }: { username: string }) {
  const toast = useToast();
  const { mutate: globalMutate } = useSWRConfig();
  const { data, mutate, error } = useSWR<Thread>(`/api/messages/${username}`, { refreshInterval: 4000 });
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [data?.messages.length]);
  useEffect(() => {
    if (data) {
      void globalMutate("/api/messages");
      void globalMutate("/api/me/counts");
    }
  }, [data?.messages.length, globalMutate, data]);
  if (error) return <div className="m-auto p-6 text-center text-[13px] text-gd-muted">{(error as Error).message}</div>;
  if (!data) return <div className="p-4"><Skeleton className="h-10 w-1/3" /></div>;
  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    setBusy(true);
    try {
      const m = await api<Msg>(`/api/messages/${username}`, { body: { body: text } });
      setText("");
      await mutate({ ...data, messages: [...data.messages, m] }, { revalidate: true });
    } catch (err) {
      toast((err as Error).message, "error");
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <header className="flex items-center gap-3 border-b border-black/30 px-4 py-2.5">
        <Link href="/messages" className="rounded-[2px] p-1 text-gd-muted hover:text-white md:hidden" aria-label="Back to conversations"><ArrowLeft className="h-5 w-5" /></Link>
        <Avatar user={data.user} size={34} online={data.user.online} />
        <Link href={`/profile/${data.user.username}`} className="min-w-0 flex-1">
          <div className="truncate text-[15px] text-white">{data.user.name}</div>
          <div className="text-[11px] text-gd-dim">{data.user.online ? "Online" : "Offline"}</div>
        </Link>
        <ReportButton targetType="user" targetId={data.user.id} label="Report user" />
      </header>
      <div className="flex-1 space-y-2 overflow-y-auto p-4" aria-live="polite">
        {data.messages.length === 0 && <p className="text-center text-[13px] text-gd-muted">Say hi to {data.user.name}!</p>}
        {data.messages.map((m) => (
          <div key={m.id} className={cn("group flex", m.fromMe ? "justify-end" : "justify-start")}>
            <div className={cn("max-w-[75%] rounded-[3px] px-3 py-2 text-[14px]", m.fromMe ? "bg-[#2f6493] text-white" : "bg-[#3d4450] text-[#e5e5e5]")}>
              <p className="whitespace-pre-wrap break-words">{m.body}</p>
              <span className="mt-0.5 flex items-center gap-2 text-[10px] opacity-60">
                <TimeAgo date={m.createdAt} />
                {m.fromMe && m.readAt && " · Seen"}
                {!m.fromMe && <span className="hidden group-hover:inline"><ReportButton targetType="message" targetId={m.id} /></span>}
              </span>
            </div>
          </div>
        ))}
        <div ref={end} />
      </div>
      {data.canMessage.ok ? (
        <form onSubmit={send} className="flex gap-2 border-t border-black/30 p-3">
          <input value={text} onChange={(e) => setText(e.target.value)} maxLength={2000} placeholder={`Message ${data.user.name}`} aria-label="Message" className="gd-input" />
          <button disabled={busy || !text.trim()} className="gd-btn gd-btn-blue" aria-label="Send message"><Send className="h-4 w-4" /></button>
        </form>
      ) : (
        <p className="border-t border-black/30 p-3 text-center text-[13px] text-gd-muted">{data.canMessage.reason}</p>
      )}
    </>
  );
}
