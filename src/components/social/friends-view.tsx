"use client";
import { Check, MessageSquare, Search, UserMinus, UserPlus, Users, X } from "lucide-react";
import { DateText, TimeAgo } from "@/components/ui/time";
import Link from "next/link";
import { useEffect, useState } from "react";
import useSWR, { useSWRConfig } from "swr";
import { Avatar } from "@/components/ui/avatar";
import { EmptyState, Skeleton } from "@/components/ui/misc";
import { useToast } from "@/components/providers";
import { api } from "@/lib/api";
import { timeAgo } from "@/lib/format";

type U = { id: string; username: string; name: string; image: string | null };
type Friend = U & { online: boolean; playing: { slug: string; title: string } | null; lastSeenAt: string | null; since: string };
type Data = { friends: Friend[]; incoming: { id: string; createdAt: string; user: U }[]; outgoing: { id: string; createdAt: string; user: U }[] };

export function FriendsView() {
  const toast = useToast();
  const { mutate: globalMutate } = useSWRConfig();
  const { data, mutate, isLoading } = useSWR<Data>("/api/friends", { refreshInterval: 20_000 });
  const [q, setQ] = useState("");
  const [results, setResults] = useState<U[]>([]);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    if (q.trim().length < 2) return setResults([]);
    const t = setTimeout(async () => setResults((await api<{ items: U[] }>(`/api/users/search?q=${encodeURIComponent(q)}`)).items), 250);
    return () => clearTimeout(t);
  }, [q]);

  const act = async (key: string, fn: () => Promise<unknown>, msg: string) => {
    setBusy(key);
    try {
      await fn();
      toast(msg, "success");
      await mutate();
      void globalMutate("/api/me/counts");
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(null);
    }
  };
  const friendIds = new Set(data?.friends.map((f) => f.id));
  const outgoingIds = new Set(data?.outgoing.map((o) => o.user.id));
  const online = data?.friends.filter((f) => f.online) ?? [];
  const offline = data?.friends.filter((f) => !f.online) ?? [];

  const FriendRow = ({ f }: { f: Friend }) => (
    <li className="flex items-center gap-3 rounded-[2px] bg-black/20 p-2 hover:bg-white/5">
      <Avatar user={f} size={40} online={f.online} playing={!!f.playing} />
      <Link href={`/profile/${f.username}`} className="min-w-0 flex-1">
        <div className={f.playing ? "text-[14px] text-[#a3cf06]" : f.online ? "text-[14px] text-[#57cbde]" : "text-[14px] text-[#8f98a0]"}>{f.name}</div>
        <div className="truncate text-[12px] text-gd-dim">
          {f.playing ? <>In-game: {f.playing.title}</> : f.online ? "Online" : f.lastSeenAt ? <TimeAgo prefix="Last online " date={f.lastSeenAt} /> : "Offline"}
        </div>
      </Link>
      {f.playing && <Link href={`/game/${f.playing.slug}`} className="gd-btn gd-btn-soft hidden min-h-[28px] text-[12px] sm:inline-flex">View game</Link>}
      <Link href={`/messages/${f.username}`} className="rounded-[2px] p-2 text-gd-dim hover:bg-white/10 hover:text-white" aria-label={`Message ${f.name}`}><MessageSquare className="h-4 w-4" /></Link>
      <button onClick={() => confirm(`Remove ${f.name} from your friends?`) && act(f.id, () => api(`/api/friends/${f.id}`, { method: "DELETE" }), `Removed ${f.name}`)} className="rounded-[2px] p-2 text-gd-dim hover:bg-white/10 hover:text-white" aria-label={`Remove ${f.name}`}>
        <UserMinus className="h-4 w-4" />
      </button>
    </li>
  );

  return (
    <div className="grid gap-6 md:grid-cols-[1fr_320px]">
      <section aria-labelledby="friends-title">
        <h1 id="friends-title" className="mb-4 font-[family-name:var(--font-display)] text-[26px] uppercase tracking-wide text-white">Friends</h1>
        {isLoading && !data ? (
          <div className="space-y-2">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-14 w-full" />)}</div>
        ) : !data?.friends.length ? (
          <EmptyState title="No friends yet" icon={<Users className="h-10 w-10" />}>Search for players by username to send a friend request. Friends can see what you&apos;re playing and message you.</EmptyState>
        ) : (
          <div className="space-y-5">
            <div>
              <h2 className="mb-2 text-[12px] uppercase tracking-wider text-gd-dim">Online — {online.length}</h2>
              {online.length ? <ul className="space-y-1">{online.map((f) => <FriendRow key={f.id} f={f} />)}</ul> : <p className="text-[13px] text-gd-muted">No friends online right now.</p>}
            </div>
            {offline.length > 0 && (
              <div>
                <h2 className="mb-2 text-[12px] uppercase tracking-wider text-gd-dim">Offline — {offline.length}</h2>
                <ul className="space-y-1">{offline.map((f) => <FriendRow key={f.id} f={f} />)}</ul>
              </div>
            )}
          </div>
        )}
      </section>
      <aside className="space-y-5">
        <div className="rounded-[2px] bg-black/25 p-4">
          <h2 className="mb-2 text-[13px] font-bold uppercase tracking-wider text-[#dcdedf]">Add a friend</h2>
          <label className="flex items-center gap-2 rounded-[2px] bg-black/30 px-2">
            <Search className="h-4 w-4 text-gd-dim" aria-hidden />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by username or name" aria-label="Search players" className="h-9 w-full bg-transparent text-[13px] text-white placeholder:text-gd-dim focus:outline-none" />
          </label>
          {q.trim().length >= 2 && (
            <ul className="mt-2 space-y-1">
              {results.map((u) => (
                <li key={u.id} className="flex items-center gap-2 rounded-[2px] p-1.5 hover:bg-white/5">
                  <Avatar user={u} size={28} />
                  <Link href={`/profile/${u.username}`} className="min-w-0 flex-1 truncate text-[13px] text-[#c7d5e0]">{u.name} <span className="text-gd-dim">@{u.username}</span></Link>
                  {friendIds.has(u.id) ? (
                    <span className="text-[11px] text-gd-dim">Friends</span>
                  ) : outgoingIds.has(u.id) ? (
                    <span className="text-[11px] text-gd-dim">Requested</span>
                  ) : (
                    <button disabled={busy === u.id} onClick={() => act(u.id, () => api("/api/friends", { body: { username: u.username } }), `Friend request sent to ${u.name}`)} className="gd-btn gd-btn-soft min-h-[26px] px-2 text-[12px]">
                      <UserPlus className="h-3.5 w-3.5" /> Add
                    </button>
                  )}
                </li>
              ))}
              {!results.length && <li className="px-1 py-2 text-[12px] text-gd-dim">No players found.</li>}
            </ul>
          )}
        </div>
        <div className="rounded-[2px] bg-black/25 p-4">
          <h2 className="mb-2 text-[13px] font-bold uppercase tracking-wider text-[#dcdedf]">Friend requests {data?.incoming.length ? `(${data.incoming.length})` : ""}</h2>
          {data?.incoming.length ? (
            <ul className="space-y-2">
              {data.incoming.map((r) => (
                <li key={r.id} className="flex items-center gap-2">
                  <Avatar user={r.user} size={32} />
                  <Link href={`/profile/${r.user.username}`} className="min-w-0 flex-1 truncate text-[13px] text-[#c7d5e0]">{r.user.name}<span className="block text-[11px] text-gd-dim"><TimeAgo date={r.createdAt} /></span></Link>
                  <button disabled={busy === r.id} onClick={() => act(r.id, () => api(`/api/friends/requests/${r.id}`, { body: { action: "accept" } }), `You and ${r.user.name} are now friends`)} className="rounded-[2px] bg-[#5c7e10] p-1.5 text-white hover:brightness-110" aria-label={`Accept ${r.user.name}`}><Check className="h-4 w-4" /></button>
                  <button disabled={busy === r.id} onClick={() => act(r.id, () => api(`/api/friends/requests/${r.id}`, { body: { action: "decline" } }), "Request declined")} className="rounded-[2px] bg-black/40 p-1.5 text-gd-muted hover:text-white" aria-label={`Decline ${r.user.name}`}><X className="h-4 w-4" /></button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-[12px] text-gd-muted">No pending requests.</p>
          )}
          {data?.outgoing.length ? (
            <>
              <h3 className="mb-1 mt-4 text-[11px] uppercase text-gd-dim">Sent</h3>
              <ul className="space-y-1.5">
                {data.outgoing.map((r) => (
                  <li key={r.id} className="flex items-center gap-2 text-[13px] text-gd-muted">
                    <Avatar user={r.user} size={24} /> <span className="flex-1 truncate">{r.user.name}</span>
                    <button onClick={() => act(r.id, () => api(`/api/friends/requests/${r.id}`, { body: { action: "cancel" } }), "Request cancelled")} className="text-[11px] text-gd-dim hover:text-white">Cancel</button>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
        </div>
      </aside>
    </div>
  );
}
