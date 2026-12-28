import { ArrowLeft, Camera, Download, Gamepad2, Hand, Keyboard, Maximize, Minimize, RotateCcw, Volume2, VolumeX } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { BY_SLUG, PLATFORM_LABEL, type Game } from "../data";
import { ALLOW_EXTERNAL, bootDocument, forgetPackage, unpackForGame, type Unpacked } from "../packages";
import { actions, readSave, useStore, writeSave } from "../store";
import { bytes, clock, cn, Dialog, downloadFile, Link, navigate, Notice, useToast } from "../ui";
import { addUserScreenshot } from "../usergames";

/* Saves can arrive after the player has closed (the frame flushes on unload), so they are handled globally. */
const frameSlugs = new WeakMap<object, string>();
window.addEventListener("message", (e) => {
  const d = e.data as { source?: string; type?: string; data?: { local: Record<string, string>; cookies: Record<string, string>; idb?: string | null } } | null;
  if (!d || d.source !== "gamedeck-game" || d.type !== "gamedeck:save" || !e.source) return;
  const slug = frameSlugs.get(e.source);
  if (slug && d.data) {
    // A save without an `idb` field keeps the IndexedDB data saved before (the game didn't change it, or it was too large).
    const idb = "idb" in d.data ? d.data.idb : readSave(slug).idb;
    writeSave(slug, { local: d.data.local ?? {}, cookies: d.data.cookies ?? {}, idb });
  }
});

type Phase = "unpacking" | "starting" | "running" | "error";
type Issue = { kind: string; message: string };

export function PlayPage({ slug }: { slug: string }) {
  const game = BY_SLUG.get(slug);
  if (!game) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-black p-6 text-center">
        <p className="text-white">There's no game called “{slug}” in this file.</p>
        <Link to="/" className="gd-btn gd-btn-blue">Back to the store</Link>
      </div>
    );
  }
  if (!game.playable) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-black p-6 text-center">
        <p className="text-[18px] text-white">{game.title} can't be played here</p>
        <p className="max-w-md text-[14px] text-gd-muted">{game.unplayableReason}</p>
        <Link to={`/game/${game.slug}`} className="gd-btn gd-btn-blue">Back to the game page</Link>
      </div>
    );
  }
  if (game.externalUrl) return <WebGame game={game} />;
  return <Player game={game} />;
}

/** Web port that runs on its own site: shown in a sandboxed frame, with a link to open it in a new tab. */
function WebGame({ game }: { game: Game }) {
  const [run, setRun] = useState(0);
  useEffect(() => {
    document.title = `${game.title} · GameDeck`;
    return () => {
      document.title = "GameDeck";
    };
  }, [game.title]);
  let host = "";
  try {
    host = new URL(game.externalUrl!).host;
  } catch {}
  return (
    <div className="fixed inset-0 flex flex-col bg-black">
      <div className="z-10 flex h-[44px] shrink-0 items-center gap-1 border-b border-white/5 bg-[#0e141b] px-2 text-[13px] text-gd-text" role="toolbar" aria-label="Player controls">
        <button onClick={() => navigate(`/game/${game.slug}`)} className="flex items-center gap-1.5 rounded-[2px] px-2 py-1.5 hover:bg-white/10 hover:text-white" title="Exit to the game page">
          <ArrowLeft className="h-4 w-4" /> <span className="hidden sm:inline">Exit</span>
        </button>
        <span className="mx-1 truncate font-bold text-white">{game.title}</span>
        <span className="hidden text-gd-dim md:inline">Runs on {host}</span>
        <div className="ml-auto flex items-center gap-0.5">
          <a href={game.externalUrl} target="_blank" rel="noopener noreferrer" className="rounded-[2px] px-2 py-1.5 text-gd-link hover:bg-white/10">
            Open in new tab
          </a>
          <button onClick={() => setRun((r) => r + 1)} className="rounded-[2px] p-2 hover:bg-white/10 hover:text-white" aria-label="Restart game" title="Reload the game">
            <RotateCcw className="h-4 w-4" />
          </button>
        </div>
      </div>
      <div className="relative min-h-0 flex-1">
        <iframe
          key={run}
          src={game.externalUrl}
          title={game.title}
          className="h-full w-full border-0 bg-black"
          allow="autoplay; fullscreen; gamepad; pointer-lock; clipboard-write"
          allowFullScreen
          sandbox="allow-scripts allow-same-origin allow-forms allow-pointer-lock allow-popups allow-presentation allow-downloads"
          referrerPolicy="no-referrer"
        />
      </div>
    </div>
  );
}

function Player({ game }: { game: Game }) {
  const settings = useStore((s) => s.settings);
  const toast = useToast();
  const retro = game.kind === "retro";
  const wrap = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const pkg = useRef<Unpacked | null>(null);
  const [phase, setPhase] = useState<Phase>("unpacking");
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [issues, setIssues] = useState<Issue[]>([]);
  const [missing, setMissing] = useState<string[]>([]);
  const [blocked, setBlocked] = useState<string[]>([]);
  const [slow, setSlow] = useState(false);
  const [run, setRun] = useState(0); // bump to restart
  const [entry, setEntry] = useState<string | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [fullscreen, setFullscreen] = useState(false);
  const [toolbar, setToolbar] = useState(true);
  const [dialog, setDialog] = useState<null | "controls" | "issues">(null);
  const [shot, setShot] = useState<string | null>(null);
  const [gamepad, setGamepad] = useState<string | null>(null);
  const coarse = typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse)").matches;
  const [touch, setTouch] = useState(settings.touchControls === "on" || (settings.touchControls === "auto" && coarse));
  const volumeRef = useRef({ volume: settings.volume, muted: settings.muted });
  volumeRef.current = { volume: settings.volume, muted: settings.muted };

  const send = useCallback((msg: Record<string, unknown>, transfer: Transferable[] = []) => {
    frame.current?.contentWindow?.postMessage({ source: "gamedeck-player", ...msg }, "*", transfer);
  }, []);

  // Unpack once.
  useEffect(() => {
    let cancelled = false;
    setPhase("unpacking");
    unpackForGame(game.package!.id, retro, (done) => !cancelled && setProgress(Math.min(1, done / Math.max(1, game.package!.rawBytes))))
      .then((p) => {
        if (cancelled) return;
        pkg.current = p;
        setEntry(p.entry);
        setPhase("starting");
      })
      .catch((e: Error) => {
        if (cancelled) return;
        setError(e.message);
        setPhase("error");
      });
    return () => {
      cancelled = true;
    };
  }, [game, retro]);

  // Messages from the game frame.
  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (!frame.current || e.source !== frame.current.contentWindow) return;
      const d = e.data as { source?: string; type?: string; [k: string]: unknown };
      if (!d || d.source !== "gamedeck-game") return;
      switch (d.type) {
        case "gamedeck:boot": {
          const p = pkg.current;
          if (!p || !entry) return;
          frameSlugs.set(e.source as object, game.slug);
          const load = (q: Unpacked) => {
            // Added games are handed to the frame rather than copied (they can be hundreds of MB);
            // a restart reads them from this browser's storage again.
            const handOver = !!game.userAdded;
            send(
              {
                type: "load",
                buffer: q.buffer,
                files: q.files,
                entry,
                aliases: q.aliases,
                aliasPrefixes: q.aliasPrefixes,
                storage: readSave(game.slug),
                volume: volumeRef.current.volume,
                muted: volumeRef.current.muted,
                allowExternal: ALLOW_EXTERNAL,
              },
              handOver ? [q.buffer] : [],
            );
            if (handOver) forgetPackage(game.package!.id);
          };
          if (p.buffer.byteLength === 0 && p.files.length) {
            unpackForGame(game.package!.id, retro)
              .then((q) => {
                pkg.current = q;
                load(q);
              })
              .catch((err: Error) => {
                setError(err.message);
                setPhase("error");
              });
          } else {
            load(p);
          }
          break;
        }
        case "gamedeck:ready":
        case "gamedeck:loaded":
          setPhase((ph) => (ph === "error" ? ph : "running"));
          setSlow(false);
          if (touch && retro) send({ type: "touch", show: true });
          window.setTimeout(() => frame.current?.focus(), 50);
          break;
        case "gamedeck:error": {
          const issue = { kind: String(d.kind), message: String(d.message) };
          if (issue.kind === "fatal") {
            setError(issue.message);
            setPhase("error");
          }
          setIssues((list) => (list.length < 30 && !list.some((x) => x.message === issue.message) ? [...list, issue] : list));
          break;
        }
        case "gamedeck:blocked":
          setBlocked((list) => (list.includes(String(d.url)) || list.length > 40 ? list : [...list, String(d.url)]));
          break;
        case "gamedeck:missing":
          setMissing((list) => (list.includes(String(d.path)) ? list : [...list, String(d.path)]));
          break;
        case "gamedeck:navigate":
          setEntry(String(d.path));
          setRun((r) => r + 1);
          break;
        case "gamedeck:capture":
          if (d.dataUrl) setShot(String(d.dataUrl));
          else setIssues((list) => [...list, { kind: "capture", message: "This game doesn't draw to a canvas GameDeck can capture." }]);
          break;
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [entry, game.slug, retro, send, touch]);

  // Slow start / failure timers.
  useEffect(() => {
    if (phase !== "starting") return;
    const a = window.setTimeout(() => setSlow(true), 15000);
    const b = window.setTimeout(() => {
      setError("The game didn't finish starting. It may need a feature this browser doesn't have.");
      setPhase("error");
    }, 60000);
    return () => {
      window.clearTimeout(a);
      window.clearTimeout(b);
    };
  }, [phase, run]);

  // Play time: credited while the game runs and the page is visible.
  useEffect(() => {
    if (phase !== "running") return;
    let first = true;
    let last = Date.now();
    let pending = 0;
    const tick = () => {
      const t = Date.now();
      const delta = Math.min(10, (t - last) / 1000);
      last = t;
      if (document.visibilityState !== "visible") return;
      setElapsed((x) => x + delta);
      pending += delta;
      if (pending >= 5 || first) {
        actions.recordPlay(game.slug, Math.round(pending), first);
        pending = 0;
        first = false;
      }
    };
    const t = window.setInterval(tick, 1000);
    const flush = () => pending > 0 && actions.recordPlay(game.slug, Math.round(pending), false);
    window.addEventListener("pagehide", flush);
    return () => {
      window.clearInterval(t);
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, [phase, game.slug]);

  // Volume and background muting.
  useEffect(() => {
    send({ type: "set-volume", volume: settings.volume, muted: settings.muted });
  }, [settings.volume, settings.muted, send, phase]);
  useEffect(() => {
    const onVis = () => send({ type: "visibility", hidden: document.visibilityState !== "visible" && settings.muteInBackground });
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, [send, settings.muteInBackground]);
  useEffect(() => {
    if (phase === "running" && retro) send({ type: "touch", show: touch });
  }, [touch, phase, retro, send]);

  // Fullscreen and auto-hiding toolbar.
  useEffect(() => {
    const onFs = () => setFullscreen(document.fullscreenElement === wrap.current);
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, []);
  useEffect(() => {
    if (!fullscreen) {
      setToolbar(true);
      return;
    }
    let t = window.setTimeout(() => setToolbar(false), 2500);
    const show = () => {
      setToolbar(true);
      window.clearTimeout(t);
      t = window.setTimeout(() => setToolbar(false), 2500);
    };
    window.addEventListener("mousemove", show);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("mousemove", show);
    };
  }, [fullscreen]);

  // Gamepads.
  useEffect(() => {
    const on = (e: GamepadEvent) => setGamepad(e.gamepad.id);
    const off = () => setGamepad(navigator.getGamepads?.().find(Boolean)?.id ?? null);
    window.addEventListener("gamepadconnected", on);
    window.addEventListener("gamepaddisconnected", off);
    return () => {
      window.removeEventListener("gamepadconnected", on);
      window.removeEventListener("gamepaddisconnected", off);
    };
  }, []);

  useEffect(() => {
    document.title = `${game.title} · GameDeck`;
    return () => {
      document.title = "GameDeck";
    };
  }, [game.title]);

  const restart = () => {
    send({ type: "flush" });
    window.setTimeout(() => {
      setIssues([]);
      setMissing([]);
      setBlocked([]);
      setError(null);
      setSlow(false);
      setPhase(pkg.current ? "starting" : "unpacking");
      setEntry(pkg.current?.entry ?? null);
      setRun((r) => r + 1);
    }, 120);
  };
  const toggleFullscreen = () => {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else wrap.current?.requestFullscreen?.().catch(() => setIssues((l) => [...l, { kind: "fullscreen", message: "This browser didn't allow full screen here." }]));
  };
  const exit = () => {
    send({ type: "flush" });
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    window.setTimeout(() => navigate(`/game/${game.slug}`), 80);
  };

  const controls = game.controls?.items ?? [];
  const issueCount = issues.length + (missing.length ? 1 : 0);
  return (
    <div ref={wrap} className="fixed inset-0 flex flex-col bg-black" onMouseMove={() => fullscreen && setToolbar(true)}>
      <div className={cn("z-10 flex h-[44px] shrink-0 items-center gap-1 border-b border-white/5 bg-[#0e141b] px-2 text-[13px] text-gd-text transition-opacity", fullscreen && "absolute inset-x-0 top-0", fullscreen && !toolbar && "pointer-events-none opacity-0")} role="toolbar" aria-label="Player controls">
        <button onClick={exit} className="flex items-center gap-1.5 rounded-[2px] px-2 py-1.5 hover:bg-white/10 hover:text-white" title="Exit to the game page">
          <ArrowLeft className="h-4 w-4" /> <span className="hidden sm:inline">Exit</span>
        </button>
        <span className="mx-1 truncate font-bold text-white">{game.title}</span>
        <span className="hidden text-gd-dim md:inline">{game.adapter === "unity-webgl" ? "Unity WebGL" : PLATFORM_LABEL[game.platform]}</span>
        <span className="ml-2 hidden tabular-nums text-gd-muted sm:inline" title="Time played this session">Session {clock(elapsed)}</span>
        <div className="ml-auto flex items-center gap-0.5">
          {gamepad && (
            <span className="mr-1 hidden items-center gap-1 text-[12px] text-[#a4d007] md:flex" title={gamepad}>
              <Gamepad2 className="h-4 w-4" /> Gamepad
            </span>
          )}
          {issueCount === 0 && blocked.length > 0 && (
            <button onClick={() => setDialog("issues")} className="rounded-[2px] px-2 py-1.5 text-[12px] text-gd-muted hover:bg-white/10" title="Connections to other websites that GameDeck blocked">
              {blocked.length} blocked
            </button>
          )}
          {issueCount > 0 && (
            <button onClick={() => setDialog("issues")} className="rounded-[2px] px-2 py-1.5 text-[12px] text-[#f3d3a3] hover:bg-white/10" title="Problems the game reported">
              {issueCount} issue{issueCount === 1 ? "" : "s"}
            </button>
          )}
          <button onClick={() => actions.setSettings({ muted: !settings.muted })} className="rounded-[2px] p-2 hover:bg-white/10 hover:text-white" aria-label={settings.muted ? "Unmute" : "Mute"} aria-pressed={settings.muted}>
            {settings.muted || settings.volume === 0 ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>
          <input type="range" min={0} max={1} step={0.05} value={settings.volume} onChange={(e) => actions.setSettings({ volume: Number(e.target.value), muted: false })} className="hidden w-24 accent-[#66c0f4] sm:block" aria-label="Volume" />
          {retro && (
            <button onClick={() => setTouch(!touch)} className={cn("rounded-[2px] p-2 hover:bg-white/10 hover:text-white", touch && "text-gd-link")} aria-pressed={touch} aria-label="On-screen controller" title="On-screen controller">
              <Hand className="h-4 w-4" />
            </button>
          )}
          <button onClick={() => setDialog("controls")} className="rounded-[2px] p-2 hover:bg-white/10 hover:text-white" aria-label="Controls" title="Controls">
            <Keyboard className="h-4 w-4" />
          </button>
          <button onClick={() => send({ type: "capture", requestId: Date.now() })} disabled={phase !== "running"} className="rounded-[2px] p-2 hover:bg-white/10 hover:text-white disabled:opacity-40" aria-label="Take a screenshot" title="Take a screenshot">
            <Camera className="h-4 w-4" />
          </button>
          <button onClick={restart} className="rounded-[2px] p-2 hover:bg-white/10 hover:text-white" aria-label="Restart game" title="Restart (your saved progress is kept)">
            <RotateCcw className="h-4 w-4" />
          </button>
          <button onClick={toggleFullscreen} className="rounded-[2px] p-2 hover:bg-white/10 hover:text-white" aria-label={fullscreen ? "Exit full screen" : "Full screen"} title={fullscreen ? "Exit full screen" : "Full screen"}>
            {fullscreen ? <Minimize className="h-4 w-4" /> : <Maximize className="h-4 w-4" />}
          </button>
        </div>
      </div>

      <div className="relative min-h-0 flex-1">
        {phase !== "unpacking" && phase !== "error" && entry && (
          <iframe
            key={`${run}-${entry}`}
            ref={frame}
            title={`${game.title} (game)`}
            srcDoc={bootDocument()}
            sandbox="allow-scripts allow-pointer-lock allow-modals allow-popups allow-popups-to-escape-sandbox"
            allow="fullscreen; gamepad; autoplay; screen-wake-lock; focus-without-user-activation"
            className="absolute inset-0 h-full w-full border-0 bg-black"
          />
        )}
        {(phase === "unpacking" || phase === "starting") && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/90 p-6 text-center" role="status" aria-live="polite">
            <p className="text-[16px] text-white">{phase === "unpacking" ? `Unpacking ${game.title}…` : `Starting ${game.title}…`}</p>
            <div className="h-1.5 w-64 overflow-hidden rounded-full bg-white/10">
              <div className="h-full bg-gd-link transition-[width]" style={{ width: `${phase === "unpacking" ? Math.round(progress * 90) : 95}%` }} />
            </div>
            <p className="text-[12px] text-gd-muted">{game.package && `${bytes(game.package.rawBytes)} · ${game.package.fileCount} files · runs offline${game.userAdded ? " from this browser" : ""}`}</p>
            {slow && <p className="max-w-sm text-[13px] text-[#f3d3a3]">This is taking longer than usual. Some games wait for a click or a key press: try clicking here.</p>}
          </div>
        )}
        {phase === "error" && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center">
            <p className="text-[18px] text-white">{game.title} couldn't start</p>
            <p className="max-w-md text-[14px] text-gd-muted">{error}</p>
            <div className="flex gap-2">
              <button onClick={restart} className="gd-btn gd-btn-blue">Try again</button>
              <button onClick={exit} className="gd-btn gd-btn-dark">Back to the game page</button>
            </div>
            {issues.length > 0 && <button onClick={() => setDialog("issues")} className="text-[12px] text-gd-link underline">Show details</button>}
          </div>
        )}
      </div>

      <Dialog open={dialog === "controls"} onClose={() => setDialog(null)} title={`${game.title} controls`}>
        {controls.length ? (
          <table className="w-full text-[14px]">
            <tbody>
              {controls.map((c, i) => (
                <tr key={i} className="border-b border-white/5">
                  <td className="py-2 pr-4 text-gd-muted">{c.action}</td>
                  <td className="py-2 text-white">{c.keys}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="text-[14px] text-gd-muted">The repository doesn't document the controls. Most HTML5 games use the arrow keys, the space bar or the mouse.</p>
        )}
        {game.controls?.notes && <p className="mt-3 text-[13px] text-gd-muted">{game.controls.notes}</p>}
        <p className="mt-3 text-[12px] text-gd-dim">Click inside the game first so it receives your key presses.</p>
      </Dialog>

      <Dialog open={dialog === "issues"} onClose={() => setDialog(null)} title="What the game reported" wide>
        {missing.length > 0 && (
          <div className="mb-3">
            <Notice tone="warn">
              The game asked for {missing.length} file{missing.length === 1 ? "" : "s"} that {missing.length === 1 ? "isn't" : "aren't"} in this copy. It may still work; if something is missing, play it in the full GameDeck or from its repository.
            </Notice>
            <ul className="mt-2 max-h-40 overflow-auto font-mono text-[12px] text-gd-muted">
              {missing.map((m) => (
                <li key={m}>{m}</li>
              ))}
            </ul>
          </div>
        )}
        {blocked.length > 0 && (
          <div className="mb-3">
            <p className="text-[13px] text-gd-text">
              GameDeck blocked {blocked.length} connection{blocked.length === 1 ? "" : "s"} to other websites (usually ads, analytics or web fonts). Games here run offline and can't contact other sites; the game works without them.
            </p>
            <ul className="mt-1 max-h-32 overflow-auto font-mono text-[12px] text-gd-dim">
              {blocked.map((u) => (
                <li key={u} className="truncate">{u}</li>
              ))}
            </ul>
          </div>
        )}
        {issues.length > 0 ? (
          <ul className="space-y-1.5 text-[13px]">
            {issues.map((i, n) => (
              <li key={n} className="rounded-[2px] bg-black/30 px-2 py-1.5">
                <span className="mr-2 text-[11px] uppercase text-gd-dim">{i.kind}</span>
                <span className="text-gd-text">{i.message}</span>
              </li>
            ))}
          </ul>
        ) : (
          !missing.length && !blocked.length && <p className="text-[14px] text-gd-muted">No problems reported.</p>
        )}
        <p className="mt-3 text-[12px] text-gd-dim">Games often log harmless errors, for example about online features they can't reach from a file.</p>
      </Dialog>

      <Dialog open={!!shot} onClose={() => setShot(null)} title="Screenshot" wide>
        {shot && <img src={shot} alt={`${game.title} screenshot`} className={cn("w-full", retro && "gd-pixel")} />}
        <div className="mt-3 flex flex-wrap justify-end gap-2">
          <button className="gd-btn gd-btn-dark" onClick={() => setShot(null)}>Close</button>
          {game.userAdded && (
            <>
              <button
                className="gd-btn gd-btn-soft"
                onClick={async () => {
                  if (!shot) return;
                  try {
                    await addUserScreenshot(game.userAdded!.id, shot, "Screenshot taken while playing", false);
                    toast("Added to the game's page");
                    setShot(null);
                  } catch (e) {
                    toast((e as Error).message, "error");
                  }
                }}
              >
                Add to game page
              </button>
              <button
                className="gd-btn gd-btn-soft"
                onClick={async () => {
                  if (!shot) return;
                  try {
                    await addUserScreenshot(game.userAdded!.id, shot, "Screenshot taken while playing", true);
                    toast("Cover updated");
                    setShot(null);
                  } catch (e) {
                    toast((e as Error).message, "error");
                  }
                }}
              >
                Use as cover
              </button>
            </>
          )}
          <button
            className="gd-btn gd-btn-blue"
            onClick={async () => {
              if (!shot) return;
              const blob = await (await fetch(shot)).blob();
              downloadFile(`${game.slug}-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.png`, blob);
            }}
          >
            <Download className="h-4 w-4" /> Download PNG
          </button>
        </div>
      </Dialog>
    </div>
  );
}
