import { NextResponse } from "next/server";
import { handle } from "@/server/api";
import { gamesBySlugs, listGames, type BrowseSort } from "@/server/modules/catalog/queries";

export const GET = handle(async (req: Request) => {
  const p = new URL(req.url).searchParams;
  if (p.get("slugs")) {
    const items = await gamesBySlugs(p.get("slugs")!.split(",").slice(0, 50));
    return NextResponse.json({ items }, { headers: { "Cache-Control": "public, max-age=30" } });
  }
  const result = await listGames({
    q: p.get("q") ?? undefined,
    genre: p.get("genre") ?? undefined,
    tag: p.get("tag") ?? undefined,
    platform: p.get("platform") ?? undefined,
    license: p.get("license") ?? undefined,
    playable: p.get("playable") === "1",
    sort: (p.get("sort") as BrowseSort) ?? undefined,
    page: Number(p.get("page") ?? 1),
    pageSize: Number(p.get("pageSize") ?? 24),
  });
  return NextResponse.json(result, { headers: { "Cache-Control": "public, max-age=30, stale-while-revalidate=120" } });
});
