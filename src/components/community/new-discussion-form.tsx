"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useToast } from "@/components/providers";
import { api } from "@/lib/api";

export function NewDiscussionForm({ games, defaultGameId }: { games: { id: string; title: string }[]; defaultGameId: string }) {
  const router = useRouter();
  const toast = useToast();
  const [gameId, setGameId] = useState(defaultGameId);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="space-y-4 rounded-[2px] bg-black/25 p-5"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        try {
          const d = await api<{ id: string }>("/api/discussions", { body: { gameId: gameId || null, title, body } });
          router.push(`/community/discussions/${d.id}`);
        } catch (err) {
          toast((err as Error).message, "error");
          setBusy(false);
        }
      }}
    >
      <h2 className="text-[20px] text-white">Start a new discussion</h2>
      {/* Labels point at their fields by id, so a field's name is only its label (a wrapping label would also include every option's text). */}
      <div>
        <label htmlFor="nd-game" className="gd-label">Game</label>
        <select id="nd-game" value={gameId} onChange={(e) => setGameId(e.target.value)} className="gd-input">
          <option value="">General discussion (not about one game)</option>
          {games.map((g) => <option key={g.id} value={g.id}>{g.title}</option>)}
        </select>
      </div>
      <div>
        <label htmlFor="nd-title" className="gd-label">Title</label>
        <input id="nd-title" value={title} onChange={(e) => setTitle(e.target.value)} required minLength={4} maxLength={140} className="gd-input" />
      </div>
      <div>
        <label htmlFor="nd-body" className="gd-label">Post</label>
        <textarea id="nd-body" value={body} onChange={(e) => setBody(e.target.value)} required rows={8} maxLength={10000} className="gd-input" />
      </div>
      <p className="text-[12px] text-gd-dim">Be kind and stay on topic. Posts can be reported to moderators.</p>
      <div className="flex justify-end gap-2">
        <button type="button" onClick={() => router.back()} className="gd-btn gd-btn-dark">Cancel</button>
        <button disabled={busy} className="gd-btn gd-btn-green">Post discussion</button>
      </div>
    </form>
  );
}
