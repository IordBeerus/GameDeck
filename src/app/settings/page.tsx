import type { Metadata } from "next";
import { Suspense } from "react";
import { SettingsView } from "@/components/settings/settings-view";
import { PageContainer } from "@/components/ui/misc";
import { getViewer } from "@/server/session";

export const metadata: Metadata = { title: "Settings" };
export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const viewer = await getViewer();
  return (
    <PageContainer className="pt-6">
      <h1 className="mb-5 font-[family-name:var(--font-display)] text-[26px] uppercase tracking-wide text-white">Settings</h1>
      <Suspense>
        <SettingsView
          profile={
            viewer
              ? {
                  email: viewer.email,
                  username: viewer.username,
                  name: viewer.name,
                  bio: viewer.bio,
                  image: viewer.image,
                  profileVisibility: viewer.profileVisibility,
                  libraryVisibility: viewer.libraryVisibility,
                  showCurrentlyPlaying: viewer.showCurrentlyPlaying,
                  allowMessagesFrom: viewer.allowMessagesFrom,
                  createdAt: viewer.createdAt.toISOString(),
                }
              : null
          }
        />
      </Suspense>
    </PageContainer>
  );
}
