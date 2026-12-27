import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { NotificationsView } from "@/components/social/notifications-view";
import { PageContainer } from "@/components/ui/misc";
import { getViewer } from "@/server/session";

export const metadata: Metadata = { title: "Notifications" };

export default async function NotificationsPage() {
  if (!(await getViewer())) redirect("/login?next=/notifications");
  return (
    <PageContainer className="max-w-[900px] pt-6">
      <NotificationsView />
    </PageContainer>
  );
}
