"use client";
import { CheckCircle2, CircleAlert, ExternalLink, Eye, EyeOff, Hammer, ImagePlus, Play, RefreshCw, Camera, Trash2 } from "lucide-react";
import { DateText, TimeAgo } from "@/components/ui/time";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import Image from "@/components/ui/smart-image";
import { useToast } from "@/components/providers";
import { api } from "@/lib/api";
import { cn, formatBytes, formatDate, timeAgo } from "@/lib/format";
import type { Classification, LicenseCheck } from "@/server/db/schema";

type Game = {
  id: string; slug: string; title: string; shortDescription: string; developer: string; status: string; adapter: string; platform: string; kind: string;
  launchConfig: Record<string, unknown> | null; launchStatus: string; launchError: string | null; launchCheckedAt: string | null; licenseApproved: boolean; licenseNote: string | null;
  featuredRank: number | null; reviewNotes: string | null; metadataLocked: boolean; currentVersionId: string | null; controls: { items: { action: string; keys: string }[] } | null; attribution: string;
};
type Repo = { fullName: string; htmlUrl: string; licenseSpdx: string | null; licenseCheck: LicenseCheck | null; licenseText: string | null; classification: Classification | null; stars: number | null; topics: string[]; lastSyncedAt: string | null; syncError: string | null; defaultBranch: string | null; releases: { tag: string; assets: { name: string }[] }[] | null };
type Asset = { id: string; kind: string; url: string; attribution: string; origin: string; hidden: boolean; license: string | null };
type Version = { id: string; version: string; buildStatus: string; error: string | null; installedAt: string | null; sizeBytes: number | null; fileCount: number | null; createdAt: string };

const LICENSES = ["MIT", "Apache-2.0", "BSD-2-Clause", "BSD-3-Clause", "ISC", "Zlib", "Unlicense", "CC0-1.0", "CC-BY-4.0", "MPL-2.0", "GPL-2.0", "GPL-3.0", "LGPL-3.0", "AGPL-3.0", "WTFPL", "0BSD"];

function Card({ title, children, actions }: { title: string; children: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <section className="rounded-[2px] bg-black/25 p-4">
      <div className="mb-3 flex items-center justify-between gap-2"><h2 className="text-[15px] text-white">{title}</h2>{actions}</div>
      {children}
    </section>
  );
}

export function AdminGameEditor({ game, repo, assets, versions, tags, genres, readiness, previewUrl }: { game: Game; repo: Repo; assets: Asset[]; versions: Version[]; tags: string[]; genres: string[]; readiness: { key: string; ok: boolean; label: string; detail?: string }[]; previewUrl: string; lastJob: unknown }) {
  const toast = useToast();
  const router = useRouter();
  const [notes, setNotes] = useState(game.reviewNotes ?? "");
  const [meta, setMeta] = useState({ title: game.title, shortDescription: game.shortDescription, developer: game.developer, featuredRank: game.featuredRank ? String(game.featuredRank) : "", genres: genres.join(", "), tags: tags.join(", "), controls: (game.controls?.items ?? []).map((c) => `${c.action} = ${c.keys}`).join("\n") });
  const [spdx, setSpdx] = useState(repo.licenseCheck?.source === "admin" ? (repo.licenseSpdx ?? "") : "");
  const [launch, setLaunch] = useState(JSON.stringify(game.launchConfig ?? null, null, 2));
  const [adapter, setAdapter] = useState(game.adapter);
  const [art, setArt] = useState({ url: "", kind: "screenshot", attribution: `From the ${repo.fullName} repository` });
  const [busy, setBusy] = useState<string | null>(null);

  const call = async (key: string, fn: () => Promise<unknown>, msg: string) => {
    setBusy(key);
    try {
      await fn();
      toast(msg, "success");
      router.refresh();
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(null);
    }
  };
  const setStatus = (status: string, force = false) => call(status, () => api(`/api/admin/games/${game.id}/status`, { body: { status, notes, force } }), `Game ${status.replace("_", " ")}`);
  const job = (action: string, label: string) => call(action, () => api(`/api/admin/games/${game.id}/jobs`, { body: { action } }), `${label} queued — the worker will run it shortly`);
  const allReady = readiness.every((r) => r.ok);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-[24px] text-white">{game.title}</h1>
          <div className="text-[13px] text-gd-muted">
            <a href={repo.htmlUrl} target="_blank" rel="noreferrer" className="gd-link">{repo.fullName} <ExternalLink className="inline h-3 w-3" /></a> · status <b className="text-white">{game.status.replace("_", " ")}</b>{game.metadataLocked && " · metadata locked (edited by admin)"}
          </div>
        </div>
        <div className="flex gap-2">
          <Link href={`/game/${game.slug}`} className="gd-btn gd-btn-dark"><Eye className="h-4 w-4" /> Store page</Link>
          {game.currentVersionId && <a href={previewUrl} target="_blank" rel="noreferrer" className="gd-btn gd-btn-dark"><Play className="h-4 w-4" /> Open build</a>}
        </div>
      </div>

      <Card title="Publishing checklist">
        <ul className="mb-4 space-y-1.5">
          {readiness.map((r) => (
            <li key={r.key} className="flex gap-2 text-[13px]">
              {r.ok ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#a4d007]" /> : <CircleAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#f0c040]" />}
              <span><span className="text-white">{r.label}</span>{r.detail && <span className="block text-[12px] text-gd-dim">{r.detail}</span>}</span>
            </li>
          ))}
        </ul>
        <label className="block"><span className="gd-label">Review notes</span><textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} className="gd-input" /></label>
        <div className="mt-3 flex flex-wrap gap-2">
          <button disabled={!!busy || game.status === "approved"} onClick={() => setStatus("approved")} className="gd-btn gd-btn-green" title={allReady ? "" : "Some requirements are not met"}>Approve &amp; publish</button>
          {!allReady && game.status !== "approved" && <button disabled={!!busy} onClick={() => confirm("Publish even though requirements are not met?") && setStatus("approved", true)} className="gd-btn gd-btn-dark">Publish anyway</button>}
          <button disabled={!!busy} onClick={() => setStatus("rejected")} className="gd-btn gd-btn-danger">Reject</button>
          {game.status === "approved" && <button disabled={!!busy} onClick={() => setStatus("delisted")} className="gd-btn gd-btn-dark">Delist</button>}
          {game.status !== "pending_review" && <button disabled={!!busy} onClick={() => setStatus("pending_review")} className="gd-btn gd-btn-dark">Move to review</button>}
        </div>
      </Card>

      <div className="grid gap-4 xl:grid-cols-2">
        <Card title="License review">
          <div className="space-y-2 text-[13px]">
            <div>Detected: <b className="text-white">{repo.licenseSpdx ?? "none"}</b> <span className="text-gd-dim">(source: {repo.licenseCheck?.source ?? "—"})</span> · {repo.licenseCheck?.permitsRedistribution ? <span className="text-[#a4d007]">permits hosting</span> : <span className="text-[#ff8f6b]">does not permit hosting</span>}</div>
            <ul className="list-disc pl-5 text-[12px] text-gd-muted">{repo.licenseCheck?.notes.map((n) => <li key={n}>{n}</li>)}</ul>
            {repo.licenseText ? (
              <details><summary className="cursor-pointer text-[12px] text-gd-link">License file (first 4,000 characters)</summary><pre className="mt-2 max-h-60 overflow-auto whitespace-pre-wrap rounded-[2px] bg-black/40 p-2 text-[11px] text-gd-muted">{repo.licenseText}</pre></details>
            ) : <p className="text-[12px] text-[#ff8f6b]">No license file found in the repository.</p>}
            <p className="text-[12px] text-gd-dim">Also check that bundled art, music and fonts are covered (some projects license assets separately).</p>
            <div className="flex flex-wrap items-end gap-2 pt-1">
              <label className="text-[12px] text-gd-muted">Correct license (if detection is wrong)
                <select value={spdx} onChange={(e) => setSpdx(e.target.value)} className="gd-input mt-1 w-[180px] py-1.5"><option value="">Use detected</option>{LICENSES.map((l) => <option key={l}>{l}</option>)}</select>
              </label>
              <button disabled={!!busy} onClick={() => call("lic", () => api(`/api/admin/games/${game.id}/license`, { body: { approved: true, spdx: spdx || null } }), "License approved")} className="gd-btn gd-btn-blue">Confirm license</button>
              {game.licenseApproved && <button disabled={!!busy} onClick={() => call("lic", () => api(`/api/admin/games/${game.id}/license`, { body: { approved: false } }), "License approval revoked")} className="gd-btn gd-btn-dark">Revoke</button>}
              {game.licenseApproved && <span className="text-[12px] text-[#a4d007]"><CheckCircle2 className="mr-1 inline h-4 w-4" />Approved</span>}
            </div>
          </div>
        </Card>

        <Card title="Browser build" actions={<span className={cn("text-[12px]", game.launchStatus === "ok" ? "text-[#a4d007]" : game.launchStatus === "failed" ? "text-[#ff8f6b]" : "text-gd-muted")}>Launch: {game.launchStatus}{game.launchCheckedAt ? <> · <TimeAgo date={game.launchCheckedAt} /></> : ""}</span>}>
          {game.launchError && <p className="mb-2 rounded-[2px] bg-[#4a1d12]/60 px-2 py-1.5 text-[12px] text-[#ffc8b5]">{game.launchError}</p>}
          <div className="mb-3 flex flex-wrap gap-2">
            <button disabled={!!busy} onClick={() => job("refresh", "Repository refresh")} className="gd-btn gd-btn-soft min-h-[30px] text-[13px]"><RefreshCw className="h-4 w-4" /> Refresh from GitHub</button>
            <button disabled={!!busy || adapter === "none"} onClick={() => job("install", "Build install")} className="gd-btn gd-btn-soft min-h-[30px] text-[13px]"><Hammer className="h-4 w-4" /> Install build</button>
            <button disabled={!!busy || !game.currentVersionId} onClick={() => job("check", "Launch test")} className="gd-btn gd-btn-soft min-h-[30px] text-[13px]"><Play className="h-4 w-4" /> Test launch</button>
            <button disabled={!!busy || !game.currentVersionId} onClick={() => job("capture", "Screenshot capture")} className="gd-btn gd-btn-soft min-h-[30px] text-[13px]"><Camera className="h-4 w-4" /> Capture screenshots</button>
          </div>
          <div className="grid gap-2 sm:grid-cols-[160px_1fr]">
            <label className="text-[12px] text-gd-muted">Adapter
              <select value={adapter} onChange={(e) => setAdapter(e.target.value)} className="gd-input mt-1 py-1.5">
                <option value="html5-static">HTML5 static build</option><option value="nes-jsnes">NES (JSNES)</option><option value="gb-wasmboy">Game Boy (WasmBoy)</option><option value="none">No browser build</option>
              </select>
            </label>
            <label className="text-[12px] text-gd-muted">Launch configuration (JSON)
              <textarea value={launch} onChange={(e) => setLaunch(e.target.value)} rows={6} className="gd-input mt-1 font-mono text-[12px]" spellCheck={false} />
            </label>
          </div>
          <p className="mt-1 text-[11px] text-gd-dim">HTML5: {`{"type":"html5","ref":"gh-pages","path":"","entry":"index.html"}`} · ROM: {`{"type":"rom","system":"nes","source":"release","tag":"v1.0","asset":"game.nes"}`} or {`{"type":"rom","system":"gb","source":"repo","ref":"main","path":"rom/game.gb"}`}. GameDeck never compiles code — only prebuilt files are hosted.</p>
          <button
            disabled={!!busy}
            onClick={() => {
              let parsed: unknown;
              try {
                parsed = JSON.parse(launch);
              } catch {
                return toast("Launch configuration is not valid JSON.", "error");
              }
              void call("launch", () => api(`/api/admin/games/${game.id}`, { method: "PATCH", body: { adapter, launchConfig: parsed } }), "Launch configuration saved — install the build to apply it");
            }}
            className="gd-btn gd-btn-blue mt-2 min-h-[30px] text-[13px]"
          >
            Save launch configuration
          </button>
          <h3 className="mb-1 mt-4 text-[12px] uppercase text-gd-dim">Detection signals</h3>
          <p className="text-[12px] text-gd-muted">{repo.classification?.signals.join(" · ") || "—"}{repo.classification?.unsupportedReason && <span className="block text-[#f0c040]">{repo.classification.unsupportedReason}</span>}</p>
          <h3 className="mb-1 mt-4 text-[12px] uppercase text-gd-dim">Versions</h3>
          <ul className="space-y-1 text-[12px]">
            {versions.map((v) => (
              <li key={v.id} className="flex flex-wrap justify-between gap-2"><span className="text-[#c7d5e0]">{v.version}{v.id === game.currentVersionId && <span className="ml-1 text-[#a4d007]">(live)</span>}</span><span className={v.buildStatus === "failed" ? "text-[#ff8f6b]" : "text-gd-muted"}>{v.buildStatus}{v.installedAt ? <> · <DateText date={v.installedAt} /> · {formatBytes(v.sizeBytes)} · {v.fileCount} files</> : ""}{v.error ? ` · ${v.error}` : ""}</span></li>
            ))}
            {!versions.length && <li className="text-gd-muted">No versions yet.</li>}
          </ul>
        </Card>
      </div>

      <Card title="Store metadata" actions={game.metadataLocked ? <button onClick={() => call("unlock", () => api(`/api/admin/games/${game.id}`, { method: "PATCH", body: { unlock: true } }), "Metadata will follow GitHub again on the next sync")} className="text-[12px] text-gd-link">Unlock (follow GitHub)</button> : <span className="text-[11px] text-gd-dim">Synced from GitHub; editing locks it</span>}>
        <form
          className="grid gap-3 md:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            const controls = meta.controls.split("\n").map((l) => l.split("=").map((x) => x.trim())).filter((p) => p.length === 2 && p[0] && p[1]).map(([action, keys]) => ({ action, keys }));
            void call("meta", () => api(`/api/admin/games/${game.id}`, { method: "PATCH", body: { title: meta.title, shortDescription: meta.shortDescription, developer: meta.developer, featuredRank: meta.featuredRank ? Number(meta.featuredRank) : null, genres: meta.genres.split(",").map((s) => s.trim()).filter(Boolean), tags: meta.tags.split(",").map((s) => s.trim()).filter(Boolean), controls } }), "Metadata saved");
          }}
        >
          <label className="block"><span className="gd-label">Title</span><input value={meta.title} onChange={(e) => setMeta({ ...meta, title: e.target.value })} className="gd-input" /></label>
          <label className="block"><span className="gd-label">Developer</span><input value={meta.developer} onChange={(e) => setMeta({ ...meta, developer: e.target.value })} className="gd-input" /></label>
          <label className="block md:col-span-2"><span className="gd-label">Short description</span><textarea value={meta.shortDescription} onChange={(e) => setMeta({ ...meta, shortDescription: e.target.value })} rows={2} maxLength={300} className="gd-input" /></label>
          <label className="block"><span className="gd-label">Genres (comma separated)</span><input value={meta.genres} onChange={(e) => setMeta({ ...meta, genres: e.target.value })} className="gd-input" /></label>
          <label className="block"><span className="gd-label">Tags (comma separated)</span><input value={meta.tags} onChange={(e) => setMeta({ ...meta, tags: e.target.value })} className="gd-input" /></label>
          <label className="block"><span className="gd-label">Featured rank (1 = first, blank = not featured)</span><input type="number" min={1} max={99} value={meta.featuredRank} onChange={(e) => setMeta({ ...meta, featuredRank: e.target.value })} className="gd-input" /></label>
          <label className="block"><span className="gd-label">Controls (one per line: action = keys)</span><textarea value={meta.controls} onChange={(e) => setMeta({ ...meta, controls: e.target.value })} rows={4} className="gd-input font-mono text-[12px]" /></label>
          <div className="md:col-span-2"><button disabled={!!busy} className="gd-btn gd-btn-blue">Save metadata</button></div>
        </form>
      </Card>

      <Card title={`Artwork (${assets.length})`}>
        <p className="mb-3 text-[12px] text-gd-dim">Every image needs attribution. Only project-hosted images (GitHub) or captures of the hosted build are allowed.</p>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {assets.filter((a) => a.kind !== "video").map((a) => (
            <figure key={a.id} className={cn("overflow-hidden rounded-[2px] bg-black/30", a.hidden && "opacity-40")}>
              <div className="relative aspect-video"><Image src={a.url} alt={a.attribution} fill sizes="240px" className="object-cover" /></div>
              <figcaption className="space-y-1 p-2 text-[11px]">
                <div className="flex items-center justify-between gap-1">
                  <select value={a.kind} onChange={(e) => call(a.id, () => api(`/api/admin/assets/${a.id}`, { method: "PATCH", body: { kind: e.target.value } }), "Artwork updated")} className="rounded-[2px] bg-black/40 px-1 py-0.5 text-[11px] text-white" aria-label="Artwork type">
                    <option value="screenshot">Screenshot</option><option value="banner">Banner</option><option value="logo">Logo</option><option value="cover">Cover</option>
                  </select>
                  <span className="text-gd-dim">{a.origin}</span>
                </div>
                <div className="line-clamp-2 text-gd-muted" title={a.attribution}>{a.attribution}</div>
                <div className="flex gap-2">
                  <button onClick={() => call(a.id, () => api(`/api/admin/assets/${a.id}`, { method: "PATCH", body: { hidden: !a.hidden } }), a.hidden ? "Artwork shown" : "Artwork hidden")} className="text-gd-link hover:text-white">{a.hidden ? <><Eye className="inline h-3 w-3" /> Show</> : <><EyeOff className="inline h-3 w-3" /> Hide</>}</button>
                  <button onClick={() => confirm("Delete this artwork reference?") && call(a.id, () => api(`/api/admin/assets/${a.id}`, { method: "DELETE" }), "Artwork deleted")} className="text-gd-dim hover:text-white"><Trash2 className="inline h-3 w-3" /> Delete</button>
                </div>
              </figcaption>
            </figure>
          ))}
        </div>
        <form
          className="mt-4 grid gap-2 md:grid-cols-[1fr_140px_1fr_auto]"
          onSubmit={(e) => {
            e.preventDefault();
            void call("art", () => api(`/api/admin/games/${game.id}/assets`, { body: { ...art, license: repo.licenseSpdx } }), "Artwork added").then(() => setArt({ ...art, url: "" }));
          }}
        >
          <input value={art.url} onChange={(e) => setArt({ ...art, url: e.target.value })} placeholder="https://raw.githubusercontent.com/…/screenshot.png" aria-label="Image URL" required className="gd-input" />
          <select value={art.kind} onChange={(e) => setArt({ ...art, kind: e.target.value })} aria-label="Artwork type" className="gd-input"><option value="screenshot">Screenshot</option><option value="banner">Banner</option><option value="logo">Logo</option></select>
          <input value={art.attribution} onChange={(e) => setArt({ ...art, attribution: e.target.value })} aria-label="Attribution" required className="gd-input" />
          <button disabled={!!busy} className="gd-btn gd-btn-soft"><ImagePlus className="h-4 w-4" /> Add</button>
        </form>
      </Card>

      <Card title="Repository">
        <dl className="grid gap-x-6 gap-y-1 text-[12px] sm:grid-cols-2">
          <div className="flex justify-between"><dt className="text-gd-dim">Default branch</dt><dd className="text-[#c7d5e0]">{repo.defaultBranch}</dd></div>
          <div className="flex justify-between"><dt className="text-gd-dim">Stars</dt><dd className="text-[#c7d5e0]">{repo.stars ?? "—"}</dd></div>
          <div className="flex justify-between"><dt className="text-gd-dim">Last synced</dt><dd className="text-[#c7d5e0]"><TimeAgo date={repo.lastSyncedAt} /></dd></div>
          <div className="flex justify-between"><dt className="text-gd-dim">Topics</dt><dd className="truncate text-[#c7d5e0]">{repo.topics.join(", ") || "—"}</dd></div>
        </dl>
        {repo.syncError && <p className="mt-2 text-[12px] text-[#ff8f6b]">Last sync error: {repo.syncError}</p>}
        <p className="mt-2 text-[11px] text-gd-dim">{game.attribution}</p>
      </Card>
    </div>
  );
}
