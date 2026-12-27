"use client";
import { Plus, RefreshCw, Search, Sparkles } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useToast } from "@/components/providers";
import { api } from "@/lib/api";

export function AdminQuickActions() {
  const toast = useToast();
  const router = useRouter();
  const [repo, setRepo] = useState("");
  const run = async (type: string, label: string) => {
    try {
      await api("/api/admin/jobs", { body: { type } });
      toast(`${label} queued`, "success");
      router.refresh();
    } catch (e) {
      toast((e as Error).message, "error");
    }
  };
  return (
    <section className="flex flex-wrap items-end gap-3 rounded-[2px] bg-black/25 p-4">
      <div className="flex flex-wrap gap-2">
        <button onClick={() => run("discover", "Discovery run")} className="gd-btn gd-btn-blue"><Search className="h-4 w-4" /> Discover new games</button>
        <button onClick={() => run("refresh_all", "Catalog refresh")} className="gd-btn gd-btn-soft"><RefreshCw className="h-4 w-4" /> Refresh catalog</button>
        <button onClick={() => run("check_updates", "Update check")} className="gd-btn gd-btn-soft"><Sparkles className="h-4 w-4" /> Check for game updates</button>
      </div>
      <form
        className="ml-auto flex gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            await api("/api/admin/repos", { body: { fullName: repo.trim() } });
            toast(`${repo} queued for import — it will appear in the review queue`, "success");
            setRepo("");
          } catch (err) {
            toast((err as Error).message, "error");
          }
        }}
      >
        <input value={repo} onChange={(e) => setRepo(e.target.value)} placeholder="owner/repository" aria-label="Import a repository" className="gd-input w-[220px]" required pattern="[\w.-]+/[\w.-]+" />
        <button className="gd-btn gd-btn-dark"><Plus className="h-4 w-4" /> Import</button>
      </form>
    </section>
  );
}
