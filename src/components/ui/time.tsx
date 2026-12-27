"use client";
import { formatDate, timeAgo } from "@/lib/format";

/** Relative time that tolerates server/client clock and timezone differences during hydration. */
export function TimeAgo({ date, prefix = "", className }: { date: string | Date | null | undefined; prefix?: string; className?: string }) {
  const iso = date ? new Date(date).toISOString() : undefined;
  return (
    <time dateTime={iso} suppressHydrationWarning className={className} title={iso ? new Date(iso).toLocaleString() : undefined}>
      {prefix}
      {timeAgo(date)}
    </time>
  );
}

export function DateText({ date, opts, className, fallback = "" }: { date: string | Date | null | undefined; opts?: Intl.DateTimeFormatOptions; className?: string; fallback?: string }) {
  if (!date) return <>{fallback}</>;
  return (
    <time dateTime={new Date(date).toISOString()} suppressHydrationWarning className={className}>
      {formatDate(date, opts) ?? fallback}
    </time>
  );
}
