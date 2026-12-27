"use client";
import { AlertTriangle, ArrowLeft, Camera, Gamepad2, Keyboard, Loader2, Maximize, Minimize, RefreshCw, Smartphone, Volume2, VolumeX, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { GameArt } from "@/components/ui/game-art";
import { useToast } from "@/components/providers";
import { api } from "@/lib/api";
import { cn, formatBytes } from "@/lib/format";

type Prefs = { volume: number; muteInBackground: boolean; autoFullscreen: boolean; showFps: boolean; pauseOnBlur: boolean; confirmExit: boolean; touchControls: string };
type Props = {
  game: { id: string; slug: string; title: string; kind: string; platform: string; controls: { action: string; keys: string }[]; touch: boolean };
  src: string;
  origin: string;
  sandbox: string;
  allow: string;
  touchOverlay: boolean;
  version: string | null;
  sizeBytes: number | null;
  signedIn: boolean;
  capsule: string | null;
  prefs: Prefs;
  externalAllowed: boolean;
};

type Phase = "loading" | "slow" | "playing" | "error";

function fmtTime(s: number) {
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}` : `${m}:${String(sec).padStart(2, "0")}`;
}

export function GamePlayer(p: Props) {
  const router = useRouter();
  const toast = useToast();
  const frame = useRef<HTMLIFrameElement>(null);
  const shell = useRef<HTMLDivElement>(null);
  const [phase, setPhase] = useState<Phase>("loading");
  const [progress, setProgress] = useState<{ loaded: number; total: number; count: number }>({ loaded: 0, total: p.sizeBytes ?? 0, count: 0 });
  const [errors, setErrors] = useState<string[]>([]);
  const [fatal, setFatal] = useState<string | null>(null);
  const [volume, setVolume] = useState(p.prefs.volume);
  const [muted, setMuted] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [showHelp, setShowHelp] = useState(false);
  const [gamepad, setGamepad] = useState<string | null>(null);
  const [touch, setTouch] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [toolbarHidden, setToolbarHidden] = useState(false);
  const session = useRef<string | null>(null);
  const bridgeSeen = useRef(false);
  // Render the iframe only after hydration so our message listener is attached before the game loads.
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
  }, []);

  const post = useCallback(
    (msg: Record<string, unknown>) => {
      frame.current?.contentWindow?.postMessage({ source: "gamedeck-player", ...msg }, p.origin);
    },
    [p.origin],
  );

  /* ── session tracking ── */
  useEffect(() => {
    let cancelled = false;
    let beat: ReturnType<typeof setInterval> | null = null;
    (async () => {
      try {
        const r = await api<{ sessionId: string }>("/api/play/sessions", { body: { gameId: p.game.id } });
        if (cancelled) return;
        session.current = r.sessionId;
        beat = setInterval(() => {
          if (document.visibilityState === "visible" && session.current) void fetch(`/api/play/sessions/${session.current}/heartbeat`, { method: "POST" }).catch(() => {});
        }, 30_000);
      } catch (e) {
        toast(`Play time won't be recorded: ${(e as Error).message}`, "error");
      }
    })();
    const end = () => {
      if (!session.current) return;
      navigator.sendBeacon?.(`/api/play/sessions/${session.current}/end`, new Blob([JSON.stringify({})], { type: "text/plain" }));
      session.current = null;
    };
    window.addEventListener("pagehide", end);
    return () => {
      cancelled = true;
      if (beat) clearInterval(beat);
      window.removeEventListener("pagehide", end);
      end();
    };
  }, [p.game.id, toast]);

  /* ── session clock (visible time only) ── */
  useEffect(() => {
    if (phase !== "playing") return;
    const id = setInterval(() => document.visibilityState === "visible" && setElapsed((e) => e + 1), 1000);
    return () => clearInterval(id);
  }, [phase]);

  /* ── loading timeouts ── */
  useEffect(() => {
    if (phase !== "loading") return;
    const slow = setTimeout(() => setPhase((ph) => (ph === "loading" ? "slow" : ph)), 15_000);
    return () => clearTimeout(slow);
  }, [phase, attempt]);
  useEffect(() => {
    const fail = setTimeout(() => {
      setPhase((ph) => {
        if (ph === "loading" || ph === "slow") {
          setFatal(bridgeSeen.current ? "The game started loading but never finished." : "The game host did not respond. It may be offline.");
          return "error";
        }
        return ph;
      });
    }, 60_000);
    return () => clearTimeout(fail);
  }, [attempt]);

  /* ── messages from the bridge inside the game ── */
  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      if (e.origin !== p.origin || e.source !== frame.current?.contentWindow) return;
      const d = e.data ?? {};
      if (d.source !== "gamedeck-game") return;
      bridgeSeen.current = true;
      switch (d.type) {
        case "gamedeck:manifest":
          setProgress((pr) => ({ ...pr, total: d.totalBytes || pr.total }));
          break;
        case "gamedeck:progress":
          setProgress((pr) => ({ loaded: d.loadedBytes ?? pr.loaded, total: d.totalBytes || pr.total, count: d.loadedCount ?? pr.count }));
          break;
        case "gamedeck:ready":
          post({ type: "set-volume", volume: volume / 100, muted });
          break;
        case "gamedeck:loaded":
          setPhase("playing");
          post({ type: "set-volume", volume: volume / 100, muted });
          post({ type: "touch", show: touch });
          setTimeout(() => frame.current?.focus(), 50);
          break;
        case "gamedeck:error":
          setErrors((errs) => [...errs.slice(-19), `${d.kind}: ${d.message}`]);
          break;
        case "gamedeck:capture":
          if (!d.ok) toast("Couldn't capture this game's screen (it may draw without a readable canvas).", "error");
          else void shareCapture(d.dataUrl);
          break;
      }
    };
    window.addEventListener("message", onMsg);
    return () => window.removeEventListener("message", onMsg);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.origin, volume, muted, touch]);

  /* ── volume / visibility ── */
  useEffect(() => {
    post({ type: "set-volume", volume: volume / 100, muted });
  }, [volume, muted, post]);
  useEffect(() => {
    const onVis = () => post({ type: "visibility", hidden: document.visibilityState === "hidden", muteInBackground: p.prefs.muteInBackground });
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, [post, p.prefs.muteInBackground]);

  /* ── touch controls ── */
  useEffect(() => {
    const coarse = matchMedia("(pointer: coarse)").matches;
    setTouch(p.touchOverlay && (p.prefs.touchControls === "always" || (p.prefs.touchControls === "auto" && coarse)));
  }, [p.touchOverlay, p.prefs.touchControls]);
  useEffect(() => {
    post({ type: "touch", show: touch });
  }, [touch, post]);

  /* ── fullscreen ── */
  const toggleFullscreen = useCallback(async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await shell.current?.requestFullscreen({ navigationUI: "hide" });
    } catch {
      toast("Your browser blocked fullscreen.", "error");
    }
  }, [toast]);
  useEffect(() => {
    const onFs = () => setFullscreen(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, []);
  useEffect(() => {
    if (p.prefs.autoFullscreen && phase === "playing") void shell.current?.requestFullscreen().catch(() => {});
  }, [p.prefs.autoFullscreen, phase]);

  /* ── gamepads ── */
  useEffect(() => {
    const on = (e: GamepadEvent) => setGamepad(e.gamepad.id);
    const off = () => setGamepad(null);
    window.addEventListener("gamepadconnected", on);
    window.addEventListener("gamepaddisconnected", off);
    const pads = navigator.getGamepads?.() ?? [];
    for (const pad of pads) if (pad) setGamepad(pad.id);
    return () => {
      window.removeEventListener("gamepadconnected", on);
      window.removeEventListener("gamepaddisconnected", off);
    };
  }, []);

  /* ── auto-hide toolbar in fullscreen ── */
  useEffect(() => {
    if (!fullscreen) return setToolbarHidden(false);
    let t: ReturnType<typeof setTimeout>;
    const show = () => {
      setToolbarHidden(false);
      clearTimeout(t);
      t = setTimeout(() => setToolbarHidden(true), 2500);
    };
    show();
    window.addEventListener("mousemove", show);
    return () => {
      clearTimeout(t);
      window.removeEventListener("mousemove", show);
    };
  }, [fullscreen]);

  const shareCapture = async (dataUrl: string) => {
    if (!p.signedIn) return toast("Sign in to share screenshots with the community.", "info");
    const caption = window.prompt("Add a caption for your screenshot (optional)") ?? "";
    try {
      await api("/api/screenshots", { body: { gameId: p.game.id, caption, dataUrl } });
      toast("Screenshot shared to the community", "success");
    } catch (e) {
      toast((e as Error).message, "error");
    }
  };

  const exit = () => {
    if (p.prefs.confirmExit && !confirm(`Stop playing ${p.game.title}?`)) return;
    if (document.fullscreenElement) void document.exitFullscreen();
    router.push(`/game/${p.game.slug}`);
  };

  const retry = () => {
    setFatal(null);
    setErrors([]);
    bridgeSeen.current = false;
    setProgress({ loaded: 0, total: p.sizeBytes ?? 0, count: 0 });
    setPhase("loading");
    setAttempt((a) => a + 1);
  };

  const pct = progress.total ? Math.min(95, Math.round((progress.loaded / progress.total) * 100)) : null;
  const tb = "flex h-9 items-center gap-1.5 rounded-[2px] px-2.5 text-[13px] text-[#c7d5e0] hover:bg-white/10 hover:text-white disabled:opacity-40";

  return (
    <div ref={shell} className="fixed inset-0 z-[60] flex flex-col bg-black">
      {/* toolbar */}
      <div className={cn("relative z-10 flex h-12 shrink-0 items-center gap-1 bg-gradient-to-b from-[#171a21] to-[#0e141b] px-2 shadow-[0_1px_0_rgba(255,255,255,.05)] transition-transform", toolbarHidden && fullscreen && "-translate-y-full")}>
        <button onClick={exit} className={tb} aria-label={`Exit ${p.game.title} and return to the game page`}>
          <ArrowLeft className="h-4 w-4" /> <span className="hidden sm:inline">Exit</span>
        </button>
        <div className="mx-2 min-w-0 flex-1">
          <div className="truncate text-[14px] text-white">{p.game.title}</div>
          <div className="truncate text-[11px] text-gd-dim">
            {phase === "playing" ? <>Session {fmtTime(elapsed)}{!p.signedIn && " · sign in to save playtime"}</> : phase === "error" ? "Failed to load" : "Loading…"}
            {p.version && <span className="hidden sm:inline"> · {p.version}</span>}
          </div>
        </div>
        {gamepad && (
          <span className="hidden items-center gap-1 px-2 text-[12px] text-[#a4d007] md:flex" title={gamepad}>
            <Gamepad2 className="h-4 w-4" /> Controller
          </span>
        )}
        <div className="hidden items-center gap-1 sm:flex">
          <button onClick={() => setMuted((m) => !m)} className={tb} aria-label={muted ? "Unmute" : "Mute"} aria-pressed={muted}>
            {muted || volume === 0 ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>
          <input type="range" min={0} max={100} value={muted ? 0 : volume} onChange={(e) => { setVolume(Number(e.target.value)); setMuted(false); }} aria-label="Game volume" className="w-24 accent-[#66c0f4]" />
        </div>
        {p.touchOverlay && (
          <button onClick={() => setTouch((t) => !t)} className={tb} aria-pressed={touch} aria-label="Toggle on-screen controller">
            <Smartphone className="h-4 w-4" />
          </button>
        )}
        <button onClick={() => post({ type: "capture", requestId: Date.now() })} disabled={phase !== "playing"} className={tb} aria-label="Take and share a screenshot">
          <Camera className="h-4 w-4" />
        </button>
        <button onClick={() => setShowHelp((h) => !h)} className={tb} aria-expanded={showHelp} aria-label="Show controls">
          <Keyboard className="h-4 w-4" />
        </button>
        <button onClick={toggleFullscreen} className={tb} aria-label={fullscreen ? "Exit fullscreen" : "Enter fullscreen"}>
          {fullscreen ? <Minimize className="h-4 w-4" /> : <Maximize className="h-4 w-4" />}
        </button>
      </div>

      {/* game */}
      <div className="relative flex-1">
        {mounted && <iframe
          key={attempt}
          ref={frame}
          src={p.src}
          title={`${p.game.title} game`}
          sandbox={p.sandbox}
          allow={p.allow}
          allowFullScreen
          referrerPolicy="no-referrer"
          className={cn("absolute inset-0 h-full w-full border-0 bg-black", phase !== "playing" && "invisible")}
          onLoad={() => {
            post({ type: "status" });
            // Fallback when the bridge cannot talk to us (e.g. blocked postMessage): show the frame anyway.
            setTimeout(() => setPhase((ph) => (ph === "loading" || ph === "slow" ? (bridgeSeen.current ? ph : "playing") : ph)), 2500);
          }}
          onClick={() => frame.current?.focus()}
        />}

        {(phase === "loading" || phase === "slow") && (
          <div className="absolute inset-0 flex flex-col items-center justify-center overflow-hidden" role="status" aria-live="polite">
            <div className="absolute inset-0 opacity-30 blur-xl">
              <GameArt src={p.capsule} title={p.game.title} slug={p.game.slug} platform={p.game.platform} sizes="100vw" />
            </div>
            <div className="relative w-[min(420px,86vw)] text-center">
              <Loader2 className="mx-auto mb-3 h-10 w-10 animate-spin text-gd-link" aria-hidden />
              <div className="mb-1 text-lg text-white">Loading {p.game.title}</div>
              <div className="mb-3 text-[12px] text-gd-muted">
                {progress.loaded ? `${formatBytes(progress.loaded)}${progress.total ? ` of ~${formatBytes(progress.total)}` : ""} · ${progress.count} files` : "Connecting to the game host…"}
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-white/10" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct ?? undefined} aria-label="Loading progress">
                <div className={cn("h-full bg-gradient-to-r from-[#47bfff] to-[#1a44c2] transition-[width] duration-300", pct === null && "w-1/3 animate-pulse")} style={pct !== null ? { width: `${Math.max(4, pct)}%` } : undefined} />
              </div>
              {phase === "slow" && (
                <div className="mt-4 text-[12px] text-gd-muted">
                  This is taking longer than usual.{" "}
                  <button onClick={retry} className="gd-link">Retry</button> or{" "}
                  <a href={p.src} target="_blank" rel="noreferrer" className="gd-link">open the game in a new tab</a>.
                </div>
              )}
            </div>
          </div>
        )}

        {phase === "error" && (
          <div className="absolute inset-0 flex items-center justify-center p-6" role="alert">
            <div className="max-w-lg rounded-[2px] bg-[#1b2838] p-6 shadow-2xl">
              <div className="mb-2 flex items-center gap-2 text-lg text-white"><AlertTriangle className="h-5 w-5 text-[#f0c040]" /> {p.game.title} couldn&apos;t start</div>
              <p className="mb-3 text-sm text-gd-muted">{fatal ?? "The game failed to load."} Your play session was not counted.</p>
              {errors.length > 0 && (
                <details className="mb-3 text-[12px] text-gd-dim">
                  <summary className="cursor-pointer">Technical details ({errors.length})</summary>
                  <ul className="mt-2 max-h-40 overflow-auto rounded-[2px] bg-black/40 p-2 font-mono">{errors.map((e, i) => <li key={i}>{e}</li>)}</ul>
                </details>
              )}
              <div className="flex flex-wrap gap-2">
                <button onClick={retry} className="gd-btn gd-btn-blue"><RefreshCw className="h-4 w-4" /> Try again</button>
                <a href={p.src} target="_blank" rel="noreferrer" className="gd-btn gd-btn-dark">Open in new tab</a>
                <Link href={`/game/${p.game.slug}`} className="gd-btn gd-btn-dark">Back to game page</Link>
              </div>
            </div>
          </div>
        )}

        {phase === "playing" && errors.some((e) => e.startsWith("csp:")) && !p.externalAllowed && (
          <div className="pointer-events-none absolute bottom-3 left-3 max-w-sm rounded-[2px] bg-black/70 px-3 py-2 text-[11px] text-gd-muted">
            Some third-party resources were blocked by GameDeck&apos;s game host. If the game misbehaves, report it on the community hub.
          </div>
        )}

        {showHelp && (
          <div className="absolute right-3 top-3 z-20 w-[300px] rounded-[2px] bg-[#1b2838]/95 p-4 shadow-2xl" role="dialog" aria-label="Controls">
            <div className="mb-2 flex items-center justify-between">
              <h2 className="text-[14px] text-white">Controls</h2>
              <button onClick={() => setShowHelp(false)} aria-label="Close controls" className="rounded-[2px] p-1 text-gd-muted hover:text-white"><X className="h-4 w-4" /></button>
            </div>
            {p.game.controls.length ? (
              <ul className="space-y-1.5 text-[12px]">
                {p.game.controls.map((c) => (
                  <li key={c.action + c.keys} className="flex justify-between gap-3"><span className="text-[#c7d5e0]">{c.action}</span><span className="gd-kbd text-[11px]">{c.keys}</span></li>
                ))}
              </ul>
            ) : (
              <p className="text-[12px] text-gd-muted">This game&apos;s controls aren&apos;t documented — check its title screen.</p>
            )}
            <p className="mt-3 border-t border-white/10 pt-2 text-[11px] text-gd-dim">Click the game to give it keyboard focus. Gamepads work in games that support them.</p>
          </div>
        )}
      </div>
    </div>
  );
}
