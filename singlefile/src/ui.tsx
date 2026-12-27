import { CircleExclamationPoint, X } from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { capsuleOf, PLATFORM_LABEL, PLATFORM_SHORT, type Game } from "./data";

export const cn = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

/* ───────────── formatting ───────────── */
export function formatDuration(seconds: number) {
  if (seconds < 60) return seconds > 0 ? "under a minute" : "0 minutes";
  const m = Math.round(seconds / 60);
  if (m < 60) return `${m} minute${m === 1 ? "" : "s"}`;
  const h = seconds / 3600;
  return `${h < 10 ? h.toFixed(1) : Math.round(h)} hours`;
}
export function clock(seconds: number) {
  const s = Math.floor(seconds % 60).toString().padStart(2, "0");
  const m = Math.floor((seconds / 60) % 60);
  const h = Math.floor(seconds / 3600);
  return h ? `${h}:${m.toString().padStart(2, "0")}:${s}` : `${m}:${s}`;
}
export function formatDate(iso: string | null | undefined) {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}
export function timeAgo(iso: string | null | undefined) {
  if (!iso) return "never";
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 86400 * 30) return `${Math.floor(s / 86400)} days ago`;
  return formatDate(iso) ?? "";
}
export function bytes(n: number) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}
export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/* ───────────── routing (hash based, works from a file) ───────────── */
function currentRoute() {
  const h = window.location.hash.replace(/^#/, "") || "/";
  const [path, query = ""] = h.split("?");
  return { path: path || "/", params: new URLSearchParams(query) };
}
let route = currentRoute();
const routeListeners = new Set<() => void>();
window.addEventListener("hashchange", () => {
  route = currentRoute();
  routeListeners.forEach((l) => l());
});
export function useRoute() {
  return useSyncExternalStore(
    (cb) => {
      routeListeners.add(cb);
      return () => routeListeners.delete(cb);
    },
    () => route,
  );
}
export function navigate(to: string, replace = false) {
  const target = to.startsWith("#") ? to : `#${to}`;
  if (replace) {
    window.history.replaceState(null, "", target);
    route = currentRoute();
    routeListeners.forEach((l) => l());
  } else {
    window.location.hash = target.slice(1);
  }
}
export function Link({ to, className, children, onClick, ...rest }: { to: string; className?: string; children: ReactNode; onClick?: () => void } & Omit<React.AnchorHTMLAttributes<HTMLAnchorElement>, "href" | "onClick">) {
  return (
    <a href={`#${to}`} className={className} onClick={onClick} {...rest}>
      {children}
    </a>
  );
}

/* ───────────── art ───────────── */
function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return Math.abs(h);
}
export function GeneratedCover({ game, className, size = "md" }: { game: Pick<Game, "title" | "slug" | "platform">; className?: string; size?: "sm" | "md" | "lg" }) {
  const h = hash(game.slug);
  const hue = h % 360;
  const hue2 = (hue + 40 + (h % 80)) % 360;
  const pattern = h % 3;
  const bg =
    pattern === 0
      ? `radial-gradient(circle at 20% 20%, hsla(${hue2},80%,60%,.35), transparent 45%), linear-gradient(135deg, hsl(${hue},55%,22%), hsl(${hue2},60%,12%))`
      : pattern === 1
        ? `repeating-linear-gradient(45deg, hsla(${hue2},70%,55%,.08) 0 10px, transparent 10px 20px), linear-gradient(160deg, hsl(${hue},50%,25%), hsl(${hue2},55%,10%))`
        : `linear-gradient(0deg, hsla(${hue2},70%,50%,.25) 1px, transparent 1px) 0 0/100% 14px, linear-gradient(200deg, hsl(${hue},60%,24%), hsl(${hue2},50%,9%))`;
  return (
    <div className={cn("relative flex h-full w-full items-end overflow-hidden", className)} style={{ background: bg }} role="img" aria-label={`${game.title} cover (generated)`}>
      <span className="absolute right-2 top-2 rounded-sm bg-black/40 px-1.5 py-0.5 text-[10px] uppercase tracking-widest text-white/70">{PLATFORM_SHORT[game.platform]}</span>
      <span className={cn("w-full p-3 font-[family-name:var(--font-display)] font-bold leading-tight text-white drop-shadow-[0_2px_6px_rgba(0,0,0,.6)]", size === "lg" ? "text-4xl md:text-5xl" : size === "sm" ? "text-sm" : "text-xl")}>
        {game.title}
      </span>
    </div>
  );
}
export function GameArt({ game, src, className, size, alt }: { game: Game; src?: string | null; className?: string; size?: "sm" | "md" | "lg"; alt?: string }) {
  const url = src === undefined ? capsuleOf(game) : src;
  if (!url) return <GeneratedCover game={game} className={className} size={size} />;
  return (
    <div className={cn("relative h-full w-full overflow-hidden bg-black", className)}>
      <img src={url} alt={alt ?? `${game.title} screenshot`} loading="lazy" decoding="async" className={cn("h-full w-full object-cover", game.platform !== "web" && "gd-pixel")} />
    </div>
  );
}

export function PlatformBadge({ platform, className }: { platform: string; className?: string }) {
  const retro = platform !== "web";
  return (
    <span className={cn("inline-flex h-[18px] items-center rounded-[2px] px-1.5 text-[10px] font-bold uppercase tracking-wider", retro ? "bg-[#4c2f6b] text-[#e5ccff]" : "bg-[#1f4d6b] text-[#bfe6ff]", className)} title={PLATFORM_LABEL[platform]}>
      {PLATFORM_SHORT[platform]}
    </span>
  );
}

export function LogoMark({ className = "h-7 w-7" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden>
      <defs>
        <linearGradient id="gdg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#66c0f4" />
          <stop offset="1" stopColor="#1a44c2" />
        </linearGradient>
      </defs>
      <rect x="6" y="3" width="20" height="26" rx="3" fill="#1b2838" stroke="url(#gdg)" strokeWidth="2" transform="rotate(-10 16 16)" />
      <rect x="6" y="3" width="20" height="26" rx="3" fill="url(#gdg)" opacity=".9" />
      <path d="M13 10.5v11l9-5.5z" fill="#fff" />
    </svg>
  );
}
export function Logo() {
  return (
    <span className="flex items-center gap-2">
      <LogoMark />
      <span className="font-[family-name:var(--font-display)] text-[19px] font-bold tracking-[0.06em] text-white">
        GAME<span className="text-gd-link">DECK</span>
      </span>
    </span>
  );
}

export function Avatar({ name, color, size = 32 }: { name: string; color: number; size?: number }) {
  const initials = name.trim().split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase() || "P";
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center rounded-[2px] font-bold text-white"
      style={{ width: size, height: size, fontSize: size * 0.4, background: `linear-gradient(135deg, hsl(${color},55%,45%), hsl(${(color + 50) % 360},60%,25%))` }}
      aria-hidden
    >
      {initials}
    </span>
  );
}

/* ───────────── layout helpers ───────────── */
export function Page({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("mx-auto w-full max-w-[1100px] px-3 sm:px-4", className)}>{children}</div>;
}
export function SectionHeading({ title, action }: { title: string; action?: ReactNode }) {
  return (
    <div className="gd-heading-row">
      <h2 className="gd-section-title">{title}</h2>
      {action}
    </div>
  );
}
export function EmptyState({ icon, title, children, action }: { icon?: ReactNode; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-[2px] bg-black/20 px-6 py-10 text-center">
      {icon && <div className="text-gd-dim">{icon}</div>}
      <p className="text-[15px] text-white">{title}</p>
      {children && <div className="max-w-md text-[13px] text-gd-muted">{children}</div>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}
export function Notice({ children, tone = "info" }: { children: ReactNode; tone?: "info" | "warn" }) {
  return (
    <div className={cn("flex items-start gap-2 rounded-[2px] px-3 py-2 text-[13px]", tone === "warn" ? "bg-[#3d2a12] text-[#f3d3a3]" : "bg-[#1f3b54]/70 text-gd-text")}>
      <CircleExclamationPoint className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
      <div>{children}</div>
    </div>
  );
}

/* ───────────── toasts ───────────── */
type Toast = { id: number; text: string; tone: "ok" | "error" };
const ToastCtx = createContext<(text: string, tone?: "ok" | "error") => void>(() => {});
export const useToast = () => useContext(ToastCtx);
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const push = useCallback((text: string, tone: "ok" | "error" = "ok") => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t.slice(-2), { id, text, tone }]);
    window.setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3600);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="pointer-events-none fixed bottom-4 left-1/2 z-[100] flex w-[min(92vw,420px)] -translate-x-1/2 flex-col gap-2" role="status" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={cn("pointer-events-auto rounded-[3px] px-4 py-2.5 text-[14px] shadow-lg", t.tone === "error" ? "bg-[#7d2a14] text-white" : "bg-[#2a475e] text-white")}>
            {t.text}
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

/* ───────────── dialog ───────────── */
export function Dialog({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const previous = useRef<Element | null>(null);
  useEffect(() => {
    if (!open) return;
    previous.current = document.activeElement;
    const el = ref.current;
    const focusable = () => Array.from(el?.querySelectorAll<HTMLElement>("button,a[href],input,select,textarea,[tabindex]:not([tabindex='-1'])") ?? []).filter((x) => !x.hasAttribute("disabled"));
    window.setTimeout(() => (focusable()[1] ?? focusable()[0])?.focus(), 0);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
      if (e.key === "Tab") {
        const f = focusable();
        if (!f.length) return;
        const first = f[0];
        const last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("keydown", onKey, true);
      (previous.current as HTMLElement | null)?.focus?.();
    };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/70 p-3" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} role="dialog" aria-modal="true" aria-label={title} className={cn("max-h-[90vh] w-full overflow-auto rounded-[3px] bg-[#1e2a38] shadow-2xl ring-1 ring-white/10", wide ? "max-w-3xl" : "max-w-lg")}>
        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-black/30 bg-[#1e2a38] px-4 py-3">
          <h2 className="font-[family-name:var(--font-display)] text-[15px] uppercase tracking-wide text-white">{title}</h2>
          <button onClick={onClose} className="rounded-[2px] p-1 text-gd-muted hover:bg-white/10 hover:text-white" aria-label="Close">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="p-4">{children}</div>
      </div>
    </div>
  );
}

export function useConfirm() {
  const [req, setReq] = useState<{ title: string; body: ReactNode; confirm: string; danger?: boolean; resolve: (v: boolean) => void } | null>(null);
  const ask = useCallback((title: string, body: ReactNode, confirm = "Confirm", danger = false) => new Promise<boolean>((resolve) => setReq({ title, body, confirm, danger, resolve })), []);
  const close = (v: boolean) => {
    req?.resolve(v);
    setReq(null);
  };
  const node = (
    <Dialog open={!!req} onClose={() => close(false)} title={req?.title ?? ""}>
      <div className="text-[14px] text-gd-text">{req?.body}</div>
      <div className="mt-5 flex justify-end gap-2">
        <button className="gd-btn gd-btn-dark" onClick={() => close(false)}>Cancel</button>
        <button className={cn("gd-btn", req?.danger ? "gd-btn-danger" : "gd-btn-blue")} onClick={() => close(true)}>{req?.confirm}</button>
      </div>
    </Dialog>
  );
  return [ask, node] as const;
}

export function downloadFile(name: string, data: Blob | string, type = "application/json") {
  const blob = typeof data === "string" ? new Blob([data], { type }) : data;
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 5000);
}
