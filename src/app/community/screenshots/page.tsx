import type { Metadata } from "next";
import Image from "@/components/ui/smart-image";
import Link from "next/link";
import { eq } from "drizzle-orm";
import { CommunityNav } from "@/components/community/community-nav";
import { ReportButton } from "@/components/community/report-button";
import { ScreenshotUpload } from "@/components/community/screenshot-upload";
import { Avatar } from "@/components/ui/avatar";
import { EmptyState, PageContainer, Pagination } from "@/components/ui/misc";
import { timeAgo } from "@/lib/format";
import { db, schema } from "@/server/db";
import { listScreenshots } from "@/server/modules/community";
import { getViewer } from "@/server/session";

export const metadata: Metadata = { title: "Screenshots" };
export const dynamic = "force-dynamic";

export default async function ScreenshotsPage({ searchParams }: { searchParams: Promise<{ page?: string; game?: string }> }) {
  const p = await searchParams;
  const viewer = await getViewer();
  const game = p.game ? await db.query.game.findFirst({ where: eq(schema.game.slug, p.game) }) : null;
  const result = await listScreenshots({ gameId: game?.id, page: Number(p.page ?? 1), pageSize: 24 });
  const games = viewer ? await db.select({ id: schema.game.id, title: schema.game.title }).from(schema.game).where(eq(schema.game.status, "approved")).orderBy(schema.game.title) : [];
  return (
    <div>
      <CommunityNav active="screenshots" />
      <PageContainer className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-[20px] text-white">{game ? `${game.title} screenshots` : "Community screenshots"}</h2>
          {game && <Link href="/community/screenshots" className="text-[13px] text-gd-link hover:text-white">Show all games</Link>}
        </div>
        {viewer ? <ScreenshotUpload games={games} defaultGameId={game?.id ?? ""} /> : <p className="text-[13px] text-gd-muted"><Link href="/login?next=/community/screenshots" className="gd-link">Sign in</Link> to share screenshots.</p>}
        {result.items.length ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {result.items.map((s) => (
              <figure key={s.id} className="overflow-hidden rounded-[2px] bg-[#16202d]">
                <a href={s.url} target="_blank" rel="noreferrer" className="relative block aspect-video">
                  <Image src={s.url} alt={s.caption || `${s.game.title} screenshot by ${s.author.name}`} fill sizes="400px" className="object-cover" />
                </a>
                <figcaption className="flex items-center gap-2 p-2 text-[12px]">
                  <Avatar user={s.author} size={24} />
                  <span className="min-w-0 flex-1">
                    <Link href={`/game/${s.game.slug}`} className="block truncate text-[#c7d5e0] hover:text-white">{s.caption || s.game.title}</Link>
                    <span className="text-[11px] text-gd-dim">{s.author.name} · {timeAgo(s.createdAt)}</span>
                  </span>
                  <ReportButton targetType="screenshot" targetId={s.id} />
                </figcaption>
              </figure>
            ))}
          </div>
        ) : (
          <EmptyState title="No screenshots yet">Capture one with the camera button while playing, or upload an image above.</EmptyState>
        )}
        <Pagination page={result.page} pages={result.pages} hrefFor={(n) => `/community/screenshots?${game ? `game=${game.slug}&` : ""}page=${n}`} />
      </PageContainer>
    </div>
  );
}
