import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { CommunityNav } from "@/components/community/community-nav";
import { NewDiscussionForm } from "@/components/community/new-discussion-form";
import { PageContainer } from "@/components/ui/misc";
import { db, schema } from "@/server/db";
import { getViewer } from "@/server/session";

export const metadata: Metadata = { title: "New discussion" };

export default async function NewDiscussionPage({ searchParams }: { searchParams: Promise<{ game?: string }> }) {
  const { game: slug } = await searchParams;
  if (!(await getViewer())) redirect(`/login?next=${encodeURIComponent(`/community/discussions/new${slug ? `?game=${slug}` : ""}`)}`);
  const game = slug ? await db.query.game.findFirst({ where: eq(schema.game.slug, slug) }) : null;
  const games = await db.select({ id: schema.game.id, title: schema.game.title }).from(schema.game).where(eq(schema.game.status, "approved")).orderBy(schema.game.title);
  return (
    <div>
      <CommunityNav active="discussions" />
      <PageContainer className="max-w-[860px]">
        <NewDiscussionForm games={games} defaultGameId={game?.id ?? ""} />
      </PageContainer>
    </div>
  );
}
