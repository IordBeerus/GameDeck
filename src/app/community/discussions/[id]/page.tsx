import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CommunityNav } from "@/components/community/community-nav";
import { DiscussionThread } from "@/components/community/discussion-thread";
import { PageContainer } from "@/components/ui/misc";
import { getDiscussion } from "@/server/modules/community";
import { getViewer } from "@/server/session";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const d = await getDiscussion((await params).id);
  return { title: d ? d.discussion.title : "Discussion not found" };
}

export default async function DiscussionPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ page?: string }> }) {
  const viewer = await getViewer();
  const d = await getDiscussion((await params).id, { page: Number((await searchParams).page ?? 1), includeHidden: viewer?.role === "admin" });
  if (!d) notFound();
  return (
    <div>
      <CommunityNav active="discussions" />
      <PageContainer className="max-w-[1000px]">
        <nav aria-label="Breadcrumb" className="mb-2 text-[12px] text-gd-dim">
          <Link href="/community/discussions" className="hover:text-white">Discussions</Link>
          {d.game && <> › <Link href={`/community/discussions?game=${d.game.slug}`} className="hover:text-white">{d.game.title}</Link></>}
        </nav>
        <DiscussionThread data={d} />
      </PageContainer>
    </div>
  );
}
