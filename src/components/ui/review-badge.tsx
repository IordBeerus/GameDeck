import { cn, reviewSummary } from "@/lib/format";

export function ReviewBadge({ positive, total, className, showCount = true }: { positive: number; total: number; className?: string; showCount?: boolean }) {
  const s = reviewSummary(positive, total);
  const color = s.tone === "pos" ? "text-gd-pos" : s.tone === "mixed" ? "text-gd-mixed" : s.tone === "neg" ? "text-gd-neg" : "text-gd-muted";
  return (
    <span className={cn("inline-flex items-baseline gap-1", className)} title={s.pct !== null ? `${s.pct}% of the ${s.count} user reviews for this game are positive.` : "No one has reviewed this game on GameDeck yet."}>
      <span className={color}>{s.label}</span>
      {showCount && s.count > 0 && <span className="text-gd-dim">({s.count.toLocaleString()})</span>}
    </span>
  );
}
