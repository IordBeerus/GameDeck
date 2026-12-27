import type { Metadata } from "next";
import Link from "next/link";
import { SubmitView } from "@/components/submit/submit-view";
import { PageContainer } from "@/components/ui/misc";
import { getViewer } from "@/server/session";

export const metadata: Metadata = { title: "Submit a game" };

export default async function SubmitPage() {
  const viewer = await getViewer();
  return (
    <PageContainer className="max-w-[1100px] pt-6">
      <h1 className="mb-1 text-[26px] text-white">Submit a game</h1>
      <p className="mb-5 max-w-2xl text-[14px] text-gd-muted">
        Know an open-source HTML5, Unity WebGL or retro homebrew game that belongs here? Send its GitHub repository. It goes through the same build checks as games GameDeck finds itself, and an administrator reviews it before it appears in the store.
      </p>
      {viewer ? (
        <SubmitView />
      ) : (
        <div className="bg-black/25 p-6 text-center text-[14px] text-gd-text">
          <Link href="/login?next=/submit" className="gd-link">Sign in</Link> or <Link href="/register?next=/submit" className="gd-link">create an account</Link> to submit a game.
        </div>
      )}
    </PageContainer>
  );
}
