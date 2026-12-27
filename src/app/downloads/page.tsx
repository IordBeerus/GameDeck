import type { Metadata } from "next";
import { DownloadsView } from "@/components/downloads/downloads-view";
import { PageContainer } from "@/components/ui/misc";
import { env } from "@/server/env";
import { getViewer } from "@/server/session";

export const metadata: Metadata = { title: "Downloads & updates" };
export const dynamic = "force-dynamic";

export default async function DownloadsPage() {
  const viewer = await getViewer();
  return (
    <div className="gd-library-bg min-h-[70vh]">
      <PageContainer className="pt-6">
        <h1 className="mb-1 font-[family-name:var(--font-display)] text-[26px] uppercase tracking-wide text-white">Downloads</h1>
        <p className="mb-6 max-w-3xl text-[13px] text-gd-muted">
          Games on GameDeck run in your browser, so there&apos;s nothing to install to play. Here you can keep copies of games for offline play, see which games were updated, and manage the storage they use.
        </p>
        <DownloadsView signedIn={!!viewer} appUrl={env.appUrl} />
      </PageContainer>
    </div>
  );
}
