"use client";
import { Clock, Search, Tag, User, X } from "lucide-react";
import Image from "@/components/ui/smart-image";
import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useT } from "@/components/providers";
import { cn, PLATFORM_LABEL } from "@/lib/format";

type Suggest = {
  games: { id: string; slug: string; title: string; developer: string; platform: string; capsule: string | null }[];
  developers: string[];
  tags: { name: string; slug: string }[];
  genres: { name: string; slug: string }[];
};
type Option = { key: string; label: string; sub?: string; href: string; kind: "game" | "dev" | "tag" | "genre" | "recent" | "all"; image?: string | null; platform?: string };

const RECENT_KEY = "gd_recent_searches";

export function readRecent(): string[] {
  try {
    return JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]").slice(0, 8);
  } catch {
    return [];
  }
}
export function pushRecent(q: string) {
  const term = q.trim();
  if (!term) return;
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify([term, ...readRecent().filter((r) => r.toLowerCase() !== term.toLowerCase())].slice(0, 8)));
  } catch {}
}

export function SearchBox({ onNavigate, autoFocus, className }: { onNavigate?: () => void; autoFocus?: boolean; className?: string }) {
  const t = useT();
  const router = useRouter();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<Suggest | null>(null);
  const [loading, setLoading] = useState(false);
  const [active, setActive] = useState(-1);
  const [recent, setRecent] = useState<string[]>([]);
  const listId = useId();
  const wrap = useRef<HTMLDivElement>(null);

  // debounced suggestions
  useEffect(() => {
    const term = q.trim();
    if (!term) {
      setData(null);
      return;
    }
    setLoading(true);
    const ctrl = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/search/suggest?q=${encodeURIComponent(term)}`, { signal: ctrl.signal });
        setData(await res.json());
      } catch {
        /* aborted */
      } finally {
        setLoading(false);
      }
    }, 220);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [q]);

  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (wrap.current && !wrap.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);

  const options: Option[] = useMemo(() => {
    const term = q.trim();
    if (!term) return recent.map((r) => ({ key: `r:${r}`, label: r, href: `/search?q=${encodeURIComponent(r)}`, kind: "recent" as const }));
    const out: Option[] = [];
    for (const g of data?.games ?? []) out.push({ key: g.id, label: g.title, sub: `${g.developer} · ${PLATFORM_LABEL[g.platform] ?? g.platform}`, href: `/game/${g.slug}`, kind: "game", image: g.capsule, platform: g.platform });
    for (const d of data?.developers ?? []) out.push({ key: `d:${d}`, label: d, sub: "Developer", href: `/search?q=${encodeURIComponent(d)}`, kind: "dev" });
    for (const g of data?.genres ?? []) out.push({ key: `g:${g.slug}`, label: g.name, sub: "Genre", href: `/store/browse?genre=${g.slug}`, kind: "genre" });
    for (const tg of data?.tags ?? []) out.push({ key: `t:${tg.slug}`, label: tg.name, sub: "Tag", href: `/store/browse?tag=${tg.slug}`, kind: "tag" });
    out.push({ key: "all", label: `See all results for “${term}”`, href: `/search?q=${encodeURIComponent(term)}`, kind: "all" });
    return out;
  }, [data, q, recent]);

  const go = (opt: Option | null) => {
    const term = q.trim();
    const href = opt ? opt.href : `/search?q=${encodeURIComponent(term)}`;
    if (opt?.kind === "recent") pushRecent(opt.label);
    else if (term) pushRecent(term);
    setOpen(false);
    setQ("");
    onNavigate?.();
    router.push(href);
  };

  const onKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setOpen(true);
      setActive((a) => Math.min(options.length - 1, a + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => Math.max(-1, a - 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (active >= 0 && options[active]) go(options[active]);
      else if (q.trim()) go(null);
    } else if (e.key === "Escape") {
      setOpen(false);
      setActive(-1);
    }
  };

  const showList = open && (options.length > 0 || loading);

  return (
    <div ref={wrap} className={cn("relative", className)}>
      <div className="flex items-center rounded-[3px] border border-transparent bg-[#316282]/35 focus-within:border-gd-link focus-within:bg-[#0e141b]">
        <Search className="ml-2 h-4 w-4 shrink-0 text-[#7ca1c0]" aria-hidden />
        <input
          role="combobox"
          aria-expanded={showList}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
          aria-label={t("search")}
          autoFocus={autoFocus}
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setOpen(true);
            setActive(-1);
          }}
          onFocus={() => {
            setRecent(readRecent());
            setOpen(true);
          }}
          onKeyDown={onKey}
          placeholder={t("searchPlaceholder")}
          className="h-8 w-full bg-transparent px-2 text-[13px] text-white placeholder:text-[#7ca1c0] focus:outline-none"
        />
        {q && (
          <button className="mr-1 rounded-sm p-1 text-gd-dim hover:text-white" onClick={() => setQ("")} aria-label="Clear search">
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
      {showList && (
        <ul id={listId} role="listbox" className="absolute left-0 right-0 top-[calc(100%+4px)] z-[95] max-h-[70vh] overflow-y-auto rounded-sm bg-[#3d4450] py-1 shadow-2xl shadow-black/70 lg:min-w-[360px]">
          {!q.trim() && recent.length > 0 && <li className="px-3 py-1 text-[11px] uppercase tracking-wider text-[#9aa3ad]">Recent searches</li>}
          {loading && !data && (
            <li className="flex items-center gap-2 px-3 py-2 text-xs text-gd-muted">
              <span className="gd-skeleton h-3 w-24" /> Searching…
            </li>
          )}
          {options.map((o, i) => (
            <li
              key={o.key}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              onMouseEnter={() => setActive(i)}
              onMouseDown={(e) => {
                e.preventDefault();
                go(o);
              }}
              className={cn("flex cursor-pointer items-center gap-3 px-3 py-1.5", i === active ? "bg-[#dcdedf] text-[#171a21]" : "text-[#dcdedf]")}
            >
              {o.kind === "game" ? (
                <span className="relative h-[30px] w-[64px] shrink-0 overflow-hidden rounded-[2px] bg-black/40">
                  {o.image ? <Image src={o.image} alt="" fill sizes="64px" className="object-cover" /> : <span className="flex h-full items-center justify-center text-[9px] text-white/60">{PLATFORM_LABEL[o.platform ?? "web"]}</span>}
                </span>
              ) : o.kind === "recent" ? (
                <Clock className="h-4 w-4 shrink-0 opacity-60" />
              ) : o.kind === "dev" ? (
                <User className="h-4 w-4 shrink-0 opacity-60" />
              ) : o.kind === "all" ? (
                <Search className="h-4 w-4 shrink-0 opacity-60" />
              ) : (
                <Tag className="h-4 w-4 shrink-0 opacity-60" />
              )}
              <span className="min-w-0">
                <span className="block truncate text-[13px]">{o.label}</span>
                {o.sub && <span className={cn("block truncate text-[11px]", i === active ? "text-[#3d4450]" : "text-[#9aa3ad]")}>{o.sub}</span>}
              </span>
            </li>
          ))}
          {q.trim() && !loading && data && options.length <= 1 && <li className="px-3 py-2 text-xs text-[#9aa3ad]">No matching games, developers or tags.</li>}
        </ul>
      )}
    </div>
  );
}
