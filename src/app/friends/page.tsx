import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { FriendsView } from "@/components/social/friends-view";
import { PageContainer } from "@/components/ui/misc";
import { getViewer } from "@/server/session";

export const metadata: Metadata = { title: "Friends" };

export default async function FriendsPage() {
  if (!(await getViewer())) redirect("/login?next=/friends");
  return (
    <PageContainer className="max-w-[1000px] pt-6">
      <FriendsView />
    </PageContainer>
  );
}
