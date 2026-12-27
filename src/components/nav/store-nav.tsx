"use client";
import * as DM from "@radix-ui/react-dropdown-menu";
import { ChevronDown } from "lucide-react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import useSWR from "swr";
import { useT, useViewer } from "@/components/providers";
import { cn } from "@/lib/format";

type Facets = { genres: { name: string; slug: string; count: number }[]; tags: { name: string; slug: string; count: number }[] };

export function StoreNav() {
  const t = useT();
  const viewer = useViewer();
  const pathname = usePathname();
  const params = useSearchParams();
  const { data: facets } = useSWR<Facets>("/api/catalog/facets");
  const { data: counts } = useSWR<{ wishlist: number }>(viewer ? "/api/me/counts" : null);
  const link = (active: boolean) => cn("flex h-full items-center px-3 text-[13px] transition-colors hover:bg-white/10 hover:text-white", active ? "text-white" : "text-[#e5e5e5]");
  return (
    <div className="mx-auto mb-4 mt-3 flex max-w-[1240px] px-3 sm:px-5">
      <nav aria-label="Store" className="gd-store-nav gd-no-scrollbar flex h-[35px] w-full items-stretch overflow-x-auto rounded-[2px]">
        <Link href="/" className={link(pathname === "/")}>
          {t("yourStore")}
        </Link>
        <Link href="/store/browse?sort=newest" className={link(pathname === "/store/browse" && params.get("sort") === "newest")}>
          {t("newAndNoteworthy")}
        </Link>
        <DM.Root modal={false}>
          <DM.Trigger className={cn(link(false), "gap-1")}>
            {t("categories")} <ChevronDown className="h-3 w-3" />
          </DM.Trigger>
          <DM.Portal>
            <DM.Content align="start" sideOffset={2} className="z-[90] grid min-w-[420px] grid-cols-2 gap-x-6 rounded-sm bg-[#1d2b3c] p-4 text-[13px] shadow-2xl shadow-black/70">
              <div>
                <div className="mb-1 text-[11px] uppercase tracking-wider text-gd-link">Genres</div>
                {(facets?.genres ?? []).map((g) => (
                  <DM.Item key={g.slug} asChild>
                    <Link href={`/store/browse?genre=${g.slug}`} className="flex justify-between rounded-[2px] px-2 py-1 text-[#c7d5e0] outline-none data-[highlighted]:bg-white/10 data-[highlighted]:text-white">
                      {g.name} <span className="text-gd-dim">{g.count}</span>
                    </Link>
                  </DM.Item>
                ))}
              </div>
              <div>
                <div className="mb-1 text-[11px] uppercase tracking-wider text-gd-link">Platforms</div>
                {[
                  { href: "/store/browse?platform=html5", label: "HTML5 browser games" },
                  { href: "/store/retro", label: "Retro Arcade" },
                  { href: "/store/browse?platform=nes", label: "NES homebrew" },
                  { href: "/store/browse?platform=gb", label: "Game Boy homebrew" },
                  { href: "/store/browse?playable=1", label: "Playable in browser" },
                ].map((l) => (
                  <DM.Item key={l.href} asChild>
                    <Link href={l.href} className="block rounded-[2px] px-2 py-1 text-[#c7d5e0] outline-none data-[highlighted]:bg-white/10 data-[highlighted]:text-white">
                      {l.label}
                    </Link>
                  </DM.Item>
                ))}
                <div className="mb-1 mt-3 text-[11px] uppercase tracking-wider text-gd-link">Popular tags</div>
                <div className="flex flex-wrap gap-1">
                  {(facets?.tags ?? []).slice(0, 10).map((tg) => (
                    <DM.Item key={tg.slug} asChild>
                      <Link href={`/store/browse?tag=${tg.slug}`} className="gd-tag outline-none data-[highlighted]:bg-gd-tag data-[highlighted]:text-white">
                        {tg.name}
                      </Link>
                    </DM.Item>
                  ))}
                </div>
              </div>
            </DM.Content>
          </DM.Portal>
        </DM.Root>
        <Link href="/store/retro" className={link(pathname === "/store/retro")}>
          {t("retro")}
        </Link>
        <Link href="/store/queue" className={link(pathname === "/store/queue")}>
          {t("discoveryQueue")}
        </Link>
        <Link href="/wishlist" className={cn(link(pathname === "/wishlist"), "ml-auto whitespace-nowrap")}>
          {t("wishlist")} {viewer && counts ? `(${counts.wishlist})` : ""}
        </Link>
      </nav>
    </div>
  );
}
