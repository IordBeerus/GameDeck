"use client";

import { CheckCircle2, CircleAlert, Clock, Code2, Send, XCircle } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import useSWR from "swr";
import { useToast } from "@/components/providers";
import { EmptyState } from "@/components/ui/misc";
import { TimeAgo } from "@/components/ui/time";
import { api } from "@/lib/api";
import { cn } from "@/lib/format";

type Submission = {
  id: string;
  repoFullName: string;
  note: string;
  status: "queued" | "checking" | "in_review" | "approved" | "rejected" | "not_eligible" | "failed";
  message: string | null;
  createdAt: string;
  updatedAt: string;
  gameSlug: string | null;
  gameTitle: string | null;
};

const STATUS: Record<Submission["status"], { label: string; icon: React.ReactNode; tone: string }> = {
  queued: { label: "Waiting to be checked", icon: <Clock className="h-4 w-4" />, tone: "text-gd-muted" },
  checking: { label: "Checking", icon: <Clock className="h-4 w-4" />, tone: "text-gd-link" },
  in_review: { label: "In review", icon: <Clock className="h-4 w-4" />, tone: "text-[#e5c26a]" },
  approved: { label: "On GameDeck", icon: <CheckCircle2 className="h-4 w-4" />, tone: "text-[#a4d007]" },
  rejected: { label: "Not accepted", icon: <XCircle className="h-4 w-4" />, tone: "text-gd-neg" },
  not_eligible: { label: "Can't be added", icon: <CircleAlert className="h-4 w-4" />, tone: "text-gd-neg" },
  failed: { label: "Couldn't check", icon: <CircleAlert className="h-4 w-4" />, tone: "text-gd-neg" },
};

export function SubmitView() {
  const { data, mutate } = useSWR<{ submissions: Submission[] }>("/api/submissions", { refreshInterval: 15_000 });
  const [repo, setRepo] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ message: string; duplicate?: { slug: string; title: string } | null } | null>(null);
  const toast = useToast();
  const list = data?.submissions ?? [];

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
      <div className="space-y-6">
        <form
          className="space-y-3 bg-black/25 p-4"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setResult(null);
            try {
              const r = await api<{ message: string; duplicate: { slug: string; title: string } | null }>("/api/submissions", { body: { repo, note } });
              setResult(r);
              if (!r.duplicate) {
                setRepo("");
                setNote("");
              }
              await mutate();
            } catch (err) {
              toast((err as Error).message, "error");
            } finally {
              setBusy(false);
            }
          }}
        >
          <div>
            <label htmlFor="repo" className="gd-label">GitHub repository</label>
            <input id="repo" value={repo} onChange={(e) => setRepo(e.target.value)} required placeholder="https://github.com/owner/game" className="gd-input" autoComplete="off" />
          </div>
          <div>
            <label htmlFor="note" className="gd-label">Note for the reviewers (optional)</label>
            <textarea id="note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} rows={3} className="gd-input" placeholder="What is the game, and why should it be on GameDeck?" />
          </div>
          <div className="flex items-center justify-end gap-3">
            <span className="text-[12px] text-gd-dim">Up to 5 a day</span>
            <button className="gd-btn gd-btn-green" disabled={busy || !repo.trim()}>
              <Send className="h-4 w-4" /> {busy ? "Submitting…" : "Submit game"}
            </button>
          </div>
          {result && (
            <p className="rounded-[2px] bg-[#1f3b54]/70 px-3 py-2 text-[13px] text-gd-text" role="status">
              {result.message}{" "}
              {result.duplicate && (
                <Link href={`/game/${result.duplicate.slug}`} className="gd-link">Open {result.duplicate.title}</Link>
              )}
            </p>
          )}
        </form>

        <section>
          <h2 className="gd-section-title mb-3">Your submissions</h2>
          {list.length === 0 ? (
            <EmptyState title="Nothing submitted yet">Games you submit show up here with their progress.</EmptyState>
          ) : (
            <ul className="space-y-2">
              {list.map((s) => {
                const st = STATUS[s.status];
                return (
                  <li key={s.id} className="bg-black/25 p-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <a href={`https://github.com/${s.repoFullName}`} target="_blank" rel="noreferrer" className="flex items-center gap-1.5 text-[14px] text-white hover:text-gd-link">
                        <Code2 className="h-4 w-4 text-gd-dim" /> {s.gameTitle ?? s.repoFullName}
                      </a>
                      <span className={cn("ml-auto flex items-center gap-1 text-[12px]", st.tone)}>{st.icon} {st.label}</span>
                    </div>
                    {s.message && <p className="mt-1 text-[13px] text-gd-muted">{s.message}</p>}
                    <p className="mt-1 text-[11px] text-gd-dim">
                      Submitted <TimeAgo date={s.createdAt} />
                      {s.status === "approved" && s.gameSlug && (
                        <>
                          {" · "}
                          <Link href={`/game/${s.gameSlug}`} className="gd-link">Play it</Link>
                        </>
                      )}
                    </p>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      <aside className="space-y-4 text-[13px] text-gd-text">
        <div className="bg-black/25 p-4">
          <h2 className="gd-section-title mb-2">What GameDeck can host</h2>
          <ul className="list-disc space-y-1.5 pl-4 text-gd-muted">
            <li>HTML5 games whose repository contains a ready-to-play build (an <code>index.html</code> that runs without a build step).</li>
            <li>Unity WebGL exports: a folder with <code>index.html</code> and a <code>Build</code> folder, for example on the gh-pages branch.</li>
            <li>NES, Game Boy and Game Boy Color homebrew with the ROM in the repository or a GitHub release.</li>
          </ul>
        </div>
        <div className="bg-black/25 p-4">
          <h2 className="gd-section-title mb-2">What happens next</h2>
          <ol className="list-decimal space-y-1.5 pl-4 text-gd-muted">
            <li>GameDeck reads the repository from GitHub and looks for a playable build.</li>
            <li>If it qualifies, it goes to the review queue. An administrator tests it and publishes it.</li>
            <li>You get a notification either way.</li>
          </ol>
        </div>
      </aside>
    </div>
  );
}
