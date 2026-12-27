"use client";
import { EyeOff, Lock, Pin, Trash2 } from "lucide-react";
import { DateText, TimeAgo } from "@/components/ui/time";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Avatar } from "@/components/ui/avatar";
import { useToast, useViewer } from "@/components/providers";
import { api } from "@/lib/api";
import { cn, formatDate, timeAgo } from "@/lib/format";
import { ReportButton } from "./report-button";

type Author = { id: string; username: string; name: string; image: string | null; role: string } | null;
type Data = {
  discussion: { id: string; title: string; body: string; createdAt: string; pinned: boolean; locked: boolean; hidden: boolean; replyCount: number };
  author: Author;
  game: { id: string; slug: string; title: string } | null;
  replies: { id: string; body: string; createdAt: string; hidden: boolean; author: Author }[];
  total: number;
  page: number;
  pages: number;
};

function Post({ author, body, createdAt, children, highlight }: { author: Author; body: string; createdAt: string; children?: React.ReactNode; highlight?: boolean }) {
  return (
    <article className={cn("flex gap-3 rounded-[2px] p-3", highlight ? "bg-[#1f3b54]/60" : "bg-black/25")}>
      <div className="w-[120px] shrink-0 text-center">
        {author ? (
          <Link href={`/profile/${author.username}`} className="flex flex-col items-center gap-1">
            <Avatar user={author} size={48} />
            <span className="w-full truncate text-[12px] text-[#c1dbf4] hover:text-white">{author.name}</span>
            {author.role === "admin" && <span className="rounded-[2px] bg-[#1a9fff]/25 px-1 text-[10px] text-[#8fd0ff]">Moderator</span>}
          </Link>
        ) : (
          <span className="text-[12px] text-gd-dim">Deleted user</span>
        )}
      </div>
      <div className="min-w-0 flex-1">
        <div className="mb-1 text-[11px] text-gd-dim"><DateText date={createdAt} opts={{ month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" }} /></div>
        <div className="whitespace-pre-line break-words text-[14px] leading-relaxed text-[#c7d5e0]">{body}</div>
        <div className="mt-2 flex items-center justify-end gap-3">{children}</div>
      </div>
    </article>
  );
}

export function DiscussionThread({ data }: { data: Data }) {
  const viewer = useViewer();
  const toast = useToast();
  const router = useRouter();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const d = data.discussion;
  const isAdmin = viewer?.role === "admin";

  const moderate = async (patch: Record<string, boolean>) => {
    await api(`/api/discussions/${d.id}`, { method: "PATCH", body: patch }).catch((e) => toast(e.message, "error"));
    router.refresh();
  };
  const del = async (kind: "discussion" | "reply", id: string) => {
    if (!confirm(`Delete this ${kind}?`)) return;
    await api(kind === "discussion" ? `/api/discussions/${id}` : `/api/replies/${id}`, { method: "DELETE" });
    toast("Deleted", "success");
    if (kind === "discussion") router.push("/community/discussions");
    else router.refresh();
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h1 className="flex items-center gap-2 text-[22px] text-white">
          {d.pinned && <Pin className="h-5 w-5 text-[#f0c040]" aria-label="Pinned" />}
          {d.locked && <Lock className="h-5 w-5 text-gd-dim" aria-label="Locked" />}
          {d.title}
        </h1>
        {isAdmin && (
          <div className="flex gap-1" aria-label="Moderation">
            <button onClick={() => moderate({ pinned: !d.pinned })} className="gd-btn gd-btn-dark min-h-[28px] text-[12px]"><Pin className="h-3.5 w-3.5" /> {d.pinned ? "Unpin" : "Pin"}</button>
            <button onClick={() => moderate({ locked: !d.locked })} className="gd-btn gd-btn-dark min-h-[28px] text-[12px]"><Lock className="h-3.5 w-3.5" /> {d.locked ? "Unlock" : "Lock"}</button>
            <button onClick={() => moderate({ hidden: !d.hidden })} className="gd-btn gd-btn-dark min-h-[28px] text-[12px]"><EyeOff className="h-3.5 w-3.5" /> {d.hidden ? "Unhide" : "Hide"}</button>
          </div>
        )}
      </div>
      {d.hidden && <p className="rounded-[2px] bg-[#4a3a12]/60 px-3 py-2 text-[13px] text-[#f0d080]">This discussion is hidden from players (visible to moderators only).</p>}
      <Post author={data.author} body={d.body} createdAt={d.createdAt} highlight>
        {(data.author?.id === viewer?.id || isAdmin) && <button onClick={() => del("discussion", d.id)} className="inline-flex items-center gap-1 text-[11px] text-gd-dim hover:text-white"><Trash2 className="h-3 w-3" /> Delete</button>}
        {data.author?.id !== viewer?.id && <ReportButton targetType="discussion" targetId={d.id} />}
      </Post>
      <h2 className="pt-2 text-[13px] uppercase tracking-wider text-gd-dim">{data.total} {data.total === 1 ? "reply" : "replies"}</h2>
      {data.replies.map((r) => (
        <Post key={r.id} author={r.author} body={r.hidden ? "[This reply was hidden by a moderator]" : r.body} createdAt={r.createdAt}>
          {(r.author?.id === viewer?.id || isAdmin) && <button onClick={() => del("reply", r.id)} className="inline-flex items-center gap-1 text-[11px] text-gd-dim hover:text-white"><Trash2 className="h-3 w-3" /> Delete</button>}
          {r.author?.id !== viewer?.id && !r.hidden && <ReportButton targetType="reply" targetId={r.id} />}
        </Post>
      ))}
      {data.pages > 1 && (
        <div className="flex items-center justify-center gap-2 text-[13px]">
          {data.page > 1 && <Link href={`?page=${data.page - 1}`} className="gd-btn gd-btn-dark min-h-[28px]">Previous</Link>}
          <span className="text-gd-muted">Page {data.page} of {data.pages}</span>
          {data.page < data.pages && <Link href={`?page=${data.page + 1}`} className="gd-btn gd-btn-dark min-h-[28px]">Next</Link>}
        </div>
      )}
      {d.locked && !isAdmin ? (
        <p className="rounded-[2px] bg-black/25 p-3 text-center text-[13px] text-gd-muted"><Lock className="mr-1 inline h-4 w-4" /> This discussion is locked.</p>
      ) : viewer ? (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            try {
              await api(`/api/discussions/${d.id}/replies`, { body: { body: text } });
              setText("");
              router.push(`/community/discussions/${d.id}?page=${Math.max(1, Math.ceil((data.total + 1) / 30))}`);
              router.refresh();
            } catch (err) {
              toast((err as Error).message, "error");
            } finally {
              setBusy(false);
            }
          }}
          className="rounded-[2px] bg-black/25 p-3"
        >
          <label className="gd-label" htmlFor="reply">Add a reply</label>
          <textarea id="reply" value={text} onChange={(e) => setText(e.target.value)} rows={4} maxLength={10000} required className="gd-input mb-2" />
          <div className="flex justify-end"><button disabled={busy || !text.trim()} className="gd-btn gd-btn-green">Post reply</button></div>
        </form>
      ) : (
        <p className="rounded-[2px] bg-black/25 p-3 text-center text-[13px] text-gd-muted"><Link href={`/login?next=/community/discussions/${d.id}`} className="gd-link">Sign in</Link> to reply.</p>
      )}
      <p className="text-[11px] text-gd-dim">Started <TimeAgo date={d.createdAt} />{data.game && <> · <Link href={`/game/${data.game.slug}`} className="hover:text-white">{data.game.title}</Link></>}</p>
    </div>
  );
}
