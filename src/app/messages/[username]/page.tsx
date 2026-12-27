import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { MessagesView } from "@/components/social/messages-view";
import { PageContainer } from "@/components/ui/misc";
import { getViewer } from "@/server/session";

export const metadata: Metadata = { title: "Messages" };

export default async function ThreadPage({ params }: { params: Promise<{ username: string }> }) {
  const { username } = await params;
  if (!(await getViewer())) redirect(`/login?next=/messages/${username}`);
  return (
    <PageContainer className="pt-6">
      <MessagesView username={username} />
    </PageContainer>
  );
}
