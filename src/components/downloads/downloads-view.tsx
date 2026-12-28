"use client";
import { CheckCircle2, Download, HardDrive, History, Loader2, RefreshCw, Sparkles, Trash2, WifiOff } from "lucide-react";
import { DateText, TimeAgo } from "@/components/ui/time";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import useSWR from "swr";
import { GameArt } from "@/components/ui/game-art";
import { EmptyState, Skeleton } from "@/components/ui/misc";
import { useToast } from "@/components/providers";
import { api } from "@/lib/api";
import { formatBytes, formatDate, PLATFORM_LABEL, timeAgo } from "@/lib/format";

type Version = { id: string; version: string; name: string | null; status: string; publishedAt: string | null; installedAt: string | null; sizeBytes: number | null; url: string | null };
type Item = {
  id: string;
  slug: string;
  title: string;
  platform: string;
  playable: boolean;
  updateAvailable?: boolean;
  capsule: string | null;
  origin: string;
  offlineSupported: boolean;
  currentVersion: { id: string; version: string; sizeBytes: number | null; fileCount: number | null; installedAt: string | null } | null;
  history: Version[];
};
type Status = { versions: { versionId: string; files: number; bytes: number }[]; estimate: { usage: number; quota: number } | null; serviceWorker: boolean };
type Progress = { done: number; total: number; bytes: number; totalBytes: number };

/** Talks to a game's hidden installer page on the game's own origin via postMessage. */
function useInstaller(appUrl: string) {
  const frames = useRef(new Map<string, { el: HTMLIFrameElement; ready: Promise<void> }>());
  const pending = useRef(new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void; onProgress?: (p: Progress) => void }>());
  const seq = useRef(0);

  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      const d = e.data ?? {};
      if (d.source !== "gamedeck-installer") return;
      const req = pending.current.get(d.requestId);
      if (!req) return;
      if (d.type === "progress") req.onProgress?.(d);
      if (d.type === "result") {
        pending.current.delete(d.requestId);
        if (d.ok) req.resolve(d.result);
        else req.reject(new Error(d.error));
      }
    };
    window.addEventListener("message", onMsg);
    const current = frames.current;
    return () => {
      window.removeEventListener("message", onMsg);
      for (const f of current.values()) f.el.remove();
    };
  }, []);

  const frameFor = useCallback(
    (origin: string) => {
      let f = frames.current.get(origin);
      if (!f) {
        const el = document.createElement("iframe");
        el.hidden = true;
        el.title = "Offline installer";
        el.setAttribute("sandbox", "allow-scripts allow-same-origin");
        el.src = `${origin}/__gamedeck/install.html?app=${encodeURIComponent(appUrl)}`;
        const ready = new Promise<void>((resolve, reject) => {
          const timer = setTimeout(() => reject(new Error("The game host didn't respond.")), 12_000);
          const onMsg = (e: MessageEvent) => {
            if (e.origin === origin && e.data?.source === "gamedeck-installer" && e.data.type === "ready") {
              clearTimeout(timer);
              window.removeEventListener("message", onMsg);
              resolve();
            }
          };
          window.addEventListener("message", onMsg);
        });
        document.body.appendChild(el);
        f = { el, ready };
        frames.current.set(origin, f);
      }
      return f;
    },
    [appUrl],
  );

  return useCallback(
    async <T,>(origin: string, cmd: "status" | "install" | "remove", onProgress?: (p: Progress) => void): Promise<T> => {
      const f = frameFor(origin);
      await f.ready;
      const requestId = ++seq.current;
      return new Promise<T>((resolve, reject) => {
        pending.current.set(requestId, { resolve: resolve as (v: unknown) => void, reject, onProgress });
        f.el.contentWindow?.postMessage({ source: "gamedeck-downloads", cmd, requestId }, origin);
      });
    },
    [frameFor],
  );
}

export function DownloadsView({ signedIn, appUrl }: { signedIn: boolean; appUrl: string }) {
  const toast = useToast();
  const [guestSlugs, setGuestSlugs] = useState<string>("");
  useEffect(() => {
    if (signedIn) return;
    try {
      setGuestSlugs((JSON.parse(localStorage.getItem("gd_recently_viewed") ?? "[]") as string[]).join(","));
    } catch {}
  }, [signedIn]);
  const { data, mutate, isLoading } = useSWR<{ items: Item[]; offlineUnavailable: string | null }>(signedIn ? "/api/downloads" : guestSlugs ? `/api/downloads?slugs=${guestSlugs}` : null);
  const call = useInstaller(appUrl);
  const [status, setStatus] = useState<Record<string, Status | "error" | "checking">>({});
  const [progress, setProgress] = useState<Record<string, Progress | null>>({});
  const [swSupported, setSwSupported] = useState(true);
  const [appUsage, setAppUsage] = useState<{ usage: number; quota: number } | null>(null);

  const items = useMemo(() => data?.items ?? [], [data]);
  const offlineItems = items.filter((i) => i.offlineSupported);

  useEffect(() => {
    setSwSupported("serviceWorker" in navigator && "caches" in window);
    navigator.storage?.estimate?.().then((e) => setAppUsage({ usage: e.usage ?? 0, quota: e.quota ?? 0 })).catch(() => {});
  }, []);

  const refreshStatus = useCallback(
    async (item: Item) => {
      setStatus((s) => ({ ...s, [item.id]: "checking" }));
      try {
        const st = await call<Status>(item.origin, "status");
        setStatus((s) => ({ ...s, [item.id]: st }));
      } catch {
        setStatus((s) => ({ ...s, [item.id]: "error" }));
      }
    },
    [call],
  );

  useEffect(() => {
    // check offline status for the first games, three at a time
    let cancelled = false;
    (async () => {
      const queue = offlineItems.slice(0, 24);
      const worker = async () => {
        while (queue.length && !cancelled) await refreshStatus(queue.shift()!);
      };
      await Promise.all([worker(), worker(), worker()]);
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [offlineItems.map((i) => i.id).join(",")]);

  const install = async (item: Item) => {
    setProgress((p) => ({ ...p, [item.id]: { done: 0, total: 1, bytes: 0, totalBytes: item.currentVersion?.sizeBytes ?? 0 } }));
    try {
      await call(item.origin, "install", (pr) => setProgress((p) => ({ ...p, [item.id]: pr })));
      navigator.serviceWorker?.controller?.postMessage({ type: "cache-page", url: `/play/${item.slug}` });
      if (item.updateAvailable) await api(`/api/library/${item.id}`, { method: "PATCH", body: { acknowledgeUpdate: true } }).catch(() => {});
      toast(`${item.title} is available offline`, "success");
      await refreshStatus(item);
      void mutate();
    } catch (e) {
      toast(`Couldn't install ${item.title}: ${(e as Error).message}`, "error");
    } finally {
      setProgress((p) => ({ ...p, [item.id]: null }));
    }
  };
  const remove = async (item: Item) => {
    if (!confirm(`Remove the offline copy of ${item.title}? You can still play it online.`)) return;
    try {
      await call(item.origin, "remove");
      navigator.serviceWorker?.controller?.postMessage({ type: "uncache-page", url: `/play/${item.slug}` });
      toast(`Removed offline copy of ${item.title}`, "success");
      await refreshStatus(item);
    } catch (e) {
      toast((e as Error).message, "error");
    }
  };
  const acknowledge = async (item: Item) => {
    await api(`/api/library/${item.id}`, { method: "PATCH", body: { acknowledgeUpdate: true } });
    void mutate();
  };

  if (!signedIn && !guestSlugs) {
    return (
      <EmptyState title="Nothing here yet" action={<Link href="/login?next=/downloads" className="gd-btn gd-btn-blue">Sign in</Link>}>
        Sign in to manage offline copies and updates for the games in your library. As a guest, games you&apos;ve viewed recently appear here.
      </EmptyState>
    );
  }
  if (isLoading || !data) return <div className="space-y-2">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-20 w-full" />)}</div>;

  const installed = offlineItems.filter((i) => {
    const st = status[i.id];
    return typeof st === "object" && st.versions.length > 0;
  });
  const installedBytes = installed.reduce((sum, i) => sum + ((status[i.id] as Status).versions.reduce((s, v) => s + v.bytes, 0) || 0), 0);
  const updates = items.filter((i) => i.updateAvailable);
  const history = items
    .flatMap((i) => i.history.filter((h) => h.installedAt).map((h) => ({ ...h, game: i })))
    .sort((a, b) => (b.installedAt ?? "").localeCompare(a.installedAt ?? ""))
    .slice(0, 20);
  const quota = Object.values(status).find((s): s is Status => typeof s === "object" && !!s.estimate)?.estimate ?? appUsage;

  return (
    <div className="space-y-8">
      {!swSupported && (
        <p className="flex items-center gap-2 rounded-[2px] bg-[#4a3a12]/60 px-3 py-2 text-[13px] text-[#f0d080]"><WifiOff className="h-4 w-4" /> This browser doesn&apos;t support offline storage, so offline play is unavailable here.</p>
      )}

      <section className="grid gap-3 sm:grid-cols-3" aria-label="Storage">
        <div className="rounded-[2px] bg-black/30 p-4">
          <div className="flex items-center gap-2 text-[11px] uppercase tracking-wider text-gd-dim"><HardDrive className="h-4 w-4" /> Offline game storage</div>
          <div className="mt-1 text-2xl text-white">{formatBytes(installedBytes)}</div>
          <div className="text-[12px] text-gd-muted">{installed.length} game{installed.length === 1 ? "" : "s"} installed</div>
        </div>
        <div className="rounded-[2px] bg-black/30 p-4">
          <div className="text-[11px] uppercase tracking-wider text-gd-dim">Browser storage available</div>
          <div className="mt-1 text-2xl text-white">{quota ? formatBytes(quota.quota) : "Unknown"}</div>
          {quota && (
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10" aria-hidden>
              <div className="h-full bg-gd-link" style={{ width: `${Math.min(100, (quota.usage / Math.max(1, quota.quota)) * 100)}%` }} />
            </div>
          )}
        </div>
        <div className="rounded-[2px] bg-black/30 p-4">
          <div className="text-[11px] uppercase tracking-wider text-gd-dim">Updates</div>
          <div className="mt-1 text-2xl text-white">{updates.length}</div>
          <div className="text-[12px] text-gd-muted">{updates.length ? "games were updated since you last played" : "Everything is up to date"}</div>
        </div>
      </section>

      {updates.length > 0 && (
        <section aria-labelledby="updates-title">
          <h2 id="updates-title" className="mb-2 flex items-center gap-2 text-[13px] font-bold uppercase tracking-wider text-[#dcdedf]"><Sparkles className="h-4 w-4 text-[#1a9fff]" /> Updates available</h2>
          <ul className="space-y-2">
            {updates.map((i) => {
              const st = status[i.id];
              const offlineCopy = typeof st === "object" && st.versions.length > 0;
              return (
                <li key={i.id} className="flex flex-wrap items-center gap-3 rounded-[2px] bg-[#1a3a52]/50 p-2">
                  <span className="relative h-[45px] w-[96px] overflow-hidden rounded-[2px]"><GameArt src={i.capsule} title={i.title} slug={i.slug} platform={i.platform} sizes="96px" /></span>
                  <div className="min-w-0 flex-1">
                    <div className="text-[14px] text-white">{i.title}</div>
                    <div className="text-[12px] text-gd-muted">New version {i.currentVersion?.version} · {i.currentVersion?.installedAt ? <TimeAgo prefix="live " date={i.currentVersion.installedAt} /> : ""}</div>
                  </div>
                  {offlineCopy ? (
                    <button onClick={() => install(i)} disabled={!!progress[i.id]} className="gd-btn gd-btn-blue min-h-[30px] text-[13px]"><RefreshCw className="h-4 w-4" /> Update offline copy</button>
                  ) : (
                    <button onClick={() => acknowledge(i)} className="gd-btn gd-btn-dark min-h-[30px] text-[13px]">Dismiss</button>
                  )}
                  <Link href={`/play/${i.slug}`} className="gd-btn gd-btn-green min-h-[30px] text-[13px]">Play new version</Link>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <section aria-labelledby="offline-title">
        <h2 id="offline-title" className="mb-2 text-[13px] font-bold uppercase tracking-wider text-[#dcdedf]">Offline play</h2>
        {!offlineItems.length ? (
          <EmptyState title="No games can be installed yet">{data.offlineUnavailable ?? (signedIn ? "Add playable games to your library to install them for offline play." : "Open some games first.")}</EmptyState>
        ) : (
          <ul className="space-y-2">
            {offlineItems.map((i) => {
              const st = status[i.id];
              const pr = progress[i.id];
              const cached = typeof st === "object" ? st.versions : [];
              const cachedCurrent = cached.some((v) => v.versionId === i.currentVersion?.id);
              const outdated = cached.length > 0 && !cachedCurrent;
              return (
                <li key={i.id} className="flex flex-wrap items-center gap-3 rounded-[2px] bg-black/25 p-2">
                  <Link href={`/library/game/${i.slug}`} className="relative h-[45px] w-[96px] overflow-hidden rounded-[2px]"><GameArt src={i.capsule} title={i.title} slug={i.slug} platform={i.platform} sizes="96px" /></Link>
                  <div className="min-w-0 flex-1">
                    <div className="text-[14px] text-white">{i.title} <span className="text-[11px] text-gd-dim">· {PLATFORM_LABEL[i.platform]}</span></div>
                    <div className="text-[12px] text-gd-muted">
                      {st === "checking" ? "Checking…" : st === "error" ? "Game host unreachable — can't check offline status." : cached.length ? <>Installed · {formatBytes(cached.reduce((s, v) => s + v.bytes, 0))} · {cached.reduce((s, v) => s + v.files, 0)} files{outdated && <span className="ml-1 text-[#f0c040]">· older version cached</span>}</> : <>Not installed · {formatBytes(i.currentVersion?.sizeBytes)} download</>}
                    </div>
                    {pr && (
                      <div className="mt-1.5 max-w-md">
                        <div className="h-1.5 overflow-hidden rounded-full bg-white/10" role="progressbar" aria-valuemin={0} aria-valuemax={pr.total} aria-valuenow={pr.done} aria-label={`Installing ${i.title}`}>
                          <div className="h-full bg-gradient-to-r from-[#47bfff] to-[#1a44c2] transition-[width]" style={{ width: `${Math.round((pr.done / Math.max(1, pr.total)) * 100)}%` }} />
                        </div>
                        <div className="mt-0.5 text-[11px] text-gd-dim">{pr.done} / {pr.total} files · {formatBytes(pr.bytes)}{pr.totalBytes ? ` of ${formatBytes(pr.totalBytes)}` : ""}</div>
                      </div>
                    )}
                  </div>
                  <div className="flex gap-2">
                    {pr ? (
                      <span className="gd-btn gd-btn-dark min-h-[30px] text-[13px]"><Loader2 className="h-4 w-4 animate-spin" /> Installing</span>
                    ) : cachedCurrent ? (
                      <>
                        <span className="flex items-center gap-1 text-[12px] text-[#a4d007]"><CheckCircle2 className="h-4 w-4" /> Ready offline</span>
                        <button onClick={() => remove(i)} className="gd-btn gd-btn-dark min-h-[30px] text-[13px]" aria-label={`Remove offline copy of ${i.title}`}><Trash2 className="h-4 w-4" /></button>
                      </>
                    ) : (
                      <>
                        <button onClick={() => install(i)} disabled={!swSupported || st === "error"} className="gd-btn gd-btn-blue min-h-[30px] text-[13px]"><Download className="h-4 w-4" /> {outdated ? "Update" : "Install"}</button>
                        {outdated && <button onClick={() => remove(i)} className="gd-btn gd-btn-dark min-h-[30px] text-[13px]" aria-label={`Remove offline copy of ${i.title}`}><Trash2 className="h-4 w-4" /></button>}
                      </>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        <p className="mt-2 text-[11px] text-gd-dim">Offline copies are stored by your browser for each game&apos;s own address. Games that load content from the internet while playing may still need a connection.</p>
      </section>

      <section aria-labelledby="history-title">
        <h2 id="history-title" className="mb-2 flex items-center gap-2 text-[13px] font-bold uppercase tracking-wider text-[#dcdedf]"><History className="h-4 w-4" /> Update history</h2>
        {history.length ? (
          <ul className="divide-y divide-white/5 rounded-[2px] bg-black/20 text-[13px]">
            {history.map((h) => (
              <li key={h.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                <span className="text-[#c7d5e0]">{h.game.title} — <span className="text-white">{h.name ?? h.version}</span> <span className="text-gd-dim">({h.version})</span></span>
                <span className="text-[12px] text-gd-dim">Hosted on GameDeck <DateText date={h.installedAt} />{h.publishedAt ? <> · published <DateText date={h.publishedAt} /></> : ""}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[13px] text-gd-muted">No builds have been installed for your games yet.</p>
        )}
      </section>
    </div>
  );
}
