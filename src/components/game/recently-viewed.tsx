"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import useSWR from "swr";
import { GameArt } from "@/components/ui/game-art";
import { useViewer } from "@/components/providers";
import type { GameCardData } from "@/server/modules/catalog/queries";

const KEY = "gd_recently_viewed";

export function rememberView(slug: string) {
  try {
    const list: string[] = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    localStorage.setItem(KEY, JSON.stringify([slug, ...list.filter((s) => s !== slug)].slice(0, 12)));
  } catch {}
}

export function RecentlyViewed({ title }: { title: string }) {
  const viewer = useViewer();
  const [slugs, setSlugs] = useState<string[] | null>(null);
  useEffect(() => {
    try {
      setSlugs(JSON.parse(localStorage.getItem(KEY) ?? "[]"));
    } catch {
      setSlugs([]);
    }
  }, []);
  const url = viewer ? "/api/me/recently-viewed" : slugs?.length ? `/api/catalog/games?slugs=${slugs.slice(0, 5).join(",")}` : null;
  const { data } = useSWR<{ items: GameCardData[] }>(url);
  const items = data?.items?.slice(0, 5) ?? [];
  return (
    <div>
      <h3 className="mb-1.5 text-[11px] uppercase tracking-wider text-[#8bc53f]">{title}</h3>
      {items.length === 0 ? (
        <p className="text-[12px] text-gd-dim">Games you open will show up here.</p>
      ) : (
        <ul className="flex flex-col gap-1.5">
          {items.map((g) => (
            <li key={g.id}>
              <Link href={`/game/${g.slug}`} className="group flex items-center gap-2 text-[12px] text-[#c7d5e0] hover:text-white">
                <span className="relative block h-[22px] w-[46px] shrink-0 overflow-hidden rounded-[2px]">
                  <GameArt src={g.art.capsule} title={g.title} slug={g.slug} platform={g.platform} sizes="46px" />
                </span>
                <span className="truncate">{g.title}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
