"use client";
import { Upload } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useToast } from "@/components/providers";
import { api } from "@/lib/api";

export function ScreenshotUpload({ games, defaultGameId }: { games: { id: string; title: string }[]; defaultGameId: string }) {
  const toast = useToast();
  const router = useRouter();
  const [gameId, setGameId] = useState(defaultGameId);
  const [caption, setCaption] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        if (!file || !gameId) return toast("Choose a game and an image.", "error");
        if (file.size > 6 * 1024 * 1024) return toast("Images must be 6 MB or smaller.", "error");
        const form = new FormData();
        form.append("gameId", gameId);
        form.append("caption", caption);
        form.append("file", file);
        setBusy(true);
        try {
          await api("/api/screenshots", { body: form });
          toast("Screenshot shared", "success");
          setFile(null);
          setCaption("");
          (e.target as HTMLFormElement).reset();
          router.refresh();
        } catch (err) {
          toast((err as Error).message, "error");
        } finally {
          setBusy(false);
        }
      }}
      className="flex flex-wrap items-end gap-3 rounded-[2px] bg-black/25 p-3"
    >
      <div className="min-w-[180px] flex-1">
        <label htmlFor="shot-game" className="gd-label">Game</label>
        <select id="shot-game" value={gameId} onChange={(e) => setGameId(e.target.value)} required className="gd-input">
          <option value="">Choose a game…</option>
          {games.map((g) => <option key={g.id} value={g.id}>{g.title}</option>)}
        </select>
      </div>
      <label className="min-w-[180px] flex-1">
        <span className="gd-label">Caption</span>
        <input value={caption} onChange={(e) => setCaption(e.target.value)} maxLength={200} className="gd-input" />
      </label>
      <label className="min-w-[180px] flex-1">
        <span className="gd-label">Image (PNG, JPEG, WebP)</span>
        <input type="file" accept="image/png,image/jpeg,image/webp" required onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="block w-full text-[13px] text-gd-muted file:mr-2 file:rounded-[2px] file:border-0 file:bg-[#3d4450] file:px-3 file:py-1.5 file:text-white" />
      </label>
      <button disabled={busy} className="gd-btn gd-btn-blue"><Upload className="h-4 w-4" /> Share</button>
    </form>
  );
}
