export function formatPlaytime(seconds: number) {
  if (!seconds) return "0 min";
  const h = seconds / 3600;
  if (h >= 1) return `${h >= 10 ? Math.round(h) : h.toFixed(1)} hrs`;
  return `${Math.max(1, Math.round(seconds / 60))} min`;
}

export function formatNumber(n: number | null | undefined) {
  if (n === null || n === undefined) return "—";
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  if (n >= 10_000) return `${Math.round(n / 1000)}k`;
  if (n >= 1000) return `${(n / 1000).toFixed(1).replace(/\.0$/, "")}k`;
  return String(n);
}

export function formatBytes(bytes: number | null | undefined) {
  if (!bytes) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  let i = 0;
  let v = bytes;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v >= 100 || i === 0 ? Math.round(v) : v.toFixed(1)} ${units[i]}`;
}

export function formatDate(iso: string | Date | null | undefined, opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric" }) {
  if (!iso) return null;
  const d = typeof iso === "string" ? new Date(iso) : iso;
  return d.toLocaleDateString("en-US", opts);
}

export function timeAgo(iso: string | Date | null | undefined) {
  if (!iso) return "never";
  const d = typeof iso === "string" ? new Date(iso) : iso;
  const s = Math.round((Date.now() - d.getTime()) / 1000);
  if (s < 45) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} hr${h === 1 ? "" : "s"} ago`;
  const days = Math.round(h / 24);
  if (days < 30) return `${days} day${days === 1 ? "" : "s"} ago`;
  return formatDate(d) ?? "";
}

export type ReviewSummary = { label: string; tone: "pos" | "mixed" | "neg" | "none"; pct: number | null; count: number };

/** Steam-style review label computed only from genuine GameDeck reviews. */
export function reviewSummary(positive: number, total: number): ReviewSummary {
  if (!total) return { label: "No user reviews", tone: "none", pct: null, count: 0 };
  const pct = Math.round((positive / total) * 100);
  if (pct >= 95 && total >= 500) return { label: "Overwhelmingly Positive", tone: "pos", pct, count: total };
  if (pct >= 80) return { label: total >= 50 ? "Very Positive" : "Positive", tone: "pos", pct, count: total };
  if (pct >= 70) return { label: "Mostly Positive", tone: "pos", pct, count: total };
  if (pct >= 40) return { label: "Mixed", tone: "mixed", pct, count: total };
  if (pct >= 20) return { label: "Mostly Negative", tone: "neg", pct, count: total };
  return { label: total >= 50 ? "Very Negative" : "Negative", tone: "neg", pct, count: total };
}

export const PLATFORM_LABEL: Record<string, string> = { web: "HTML5", nes: "NES", gb: "Game Boy", gbc: "Game Boy Color" };

export function cn(...parts: (string | false | null | undefined)[]) {
  return parts.filter(Boolean).join(" ");
}
