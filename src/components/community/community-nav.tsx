import Link from "next/link";
import { cn } from "@/lib/format";

export function CommunityNav({ active }: { active: "home" | "discussions" | "reviews" | "screenshots" }) {
  const items = [
    { id: "home", href: "/community", label: "Home" },
    { id: "discussions", href: "/community/discussions", label: "Discussions" },
    { id: "reviews", href: "/community/reviews", label: "Reviews" },
    { id: "screenshots", href: "/community/screenshots", label: "Screenshots" },
  ];
  return (
    <div className="mb-6 bg-gradient-to-b from-[#17283a] to-transparent pt-6">
      <div className="mx-auto max-w-[1240px] px-3 sm:px-5">
        <h1 className="font-[family-name:var(--font-display)] text-[30px] font-bold uppercase tracking-wide text-white">Community Activity</h1>
        <p className="mb-3 text-[13px] text-gd-muted">Discussions, reviews and screenshots from GameDeck players. Everything here was posted by real players.</p>
        <nav aria-label="Community" className="flex gap-1 border-b border-white/10">
          {items.map((i) => (
            <Link key={i.id} href={i.href} aria-current={active === i.id ? "page" : undefined} className={cn("-mb-px border-b-2 px-4 py-2 text-[14px]", active === i.id ? "border-gd-accent text-white" : "border-transparent text-gd-muted hover:text-white")}>
              {i.label}
            </Link>
          ))}
        </nav>
      </div>
    </div>
  );
}
