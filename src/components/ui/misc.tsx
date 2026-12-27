import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/format";

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("gd-skeleton", className)} aria-hidden />;
}

export function EmptyState({ title, children, action, icon }: { title: string; children?: React.ReactNode; action?: React.ReactNode; icon?: React.ReactNode }) {
  return (
    <div className="gd-panel flex flex-col items-center justify-center gap-3 rounded-sm px-6 py-12 text-center">
      {icon && <div className="text-gd-dim">{icon}</div>}
      <h3 className="text-lg text-white">{title}</h3>
      {children && <div className="max-w-md text-sm text-gd-muted">{children}</div>}
      {action}
    </div>
  );
}

export function Pagination({ page, pages, hrefFor }: { page: number; pages: number; hrefFor: (p: number) => string }) {
  if (pages <= 1) return null;
  const nums = Array.from(new Set([1, page - 2, page - 1, page, page + 1, page + 2, pages])).filter((p) => p >= 1 && p <= pages).sort((a, b) => a - b);
  return (
    <nav aria-label="Pagination" className="mt-6 flex items-center justify-center gap-1 text-sm">
      {page > 1 ? (
        <Link className="gd-btn gd-btn-dark min-h-8 px-2" href={hrefFor(page - 1)} aria-label="Previous page">
          <ChevronLeft className="h-4 w-4" />
        </Link>
      ) : null}
      {nums.map((n, i) => (
        <span key={n} className="flex items-center gap-1">
          {i > 0 && n - nums[i - 1] > 1 && <span className="px-1 text-gd-dim">…</span>}
          <Link href={hrefFor(n)} aria-current={n === page ? "page" : undefined} className={cn("gd-btn min-h-8 px-3", n === page ? "gd-btn-blue" : "gd-btn-dark")}>
            {n}
          </Link>
        </span>
      ))}
      {page < pages ? (
        <Link className="gd-btn gd-btn-dark min-h-8 px-2" href={hrefFor(page + 1)} aria-label="Next page">
          <ChevronRight className="h-4 w-4" />
        </Link>
      ) : null}
    </nav>
  );
}

export function SectionHeading({ title, href, linkLabel = "See all", children }: { title: string; href?: string; linkLabel?: string; children?: React.ReactNode }) {
  return (
    <div className="gd-heading-row">
      <h2 className="gd-section-title">{title}</h2>
      <div className="flex items-center gap-3">
        {children}
        {href && (
          <Link href={href} className="gd-btn gd-btn-soft min-h-6 px-3 text-xs">
            {linkLabel}
          </Link>
        )}
      </div>
    </div>
  );
}

export function PageContainer({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("mx-auto w-full max-w-[1240px] px-3 sm:px-5", className)}>{children}</div>;
}
