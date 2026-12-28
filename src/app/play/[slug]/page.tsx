import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { GamePlayer } from "@/components/player/game-player";
import { gameOrigin, env } from "@/server/env";
import { getGameBySlug, isPlayable } from "@/server/modules/catalog/queries";
import { entryPath, getAdapter } from "@/server/modules/launch/adapters";
import { toClientSettings } from "@/server/modules/settings";
import { getViewer, getViewerSettings } from "@/server/session";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const d = await getGameBySlug((await params).slug);
  return { title: d ? `Playing ${d.game.title}` : "Game not found" };
}

export default async function PlayPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const viewer = await getViewer();
  const d = await getGameBySlug(slug);
  if (!d) notFound();
  const { game, currentVersion, card } = d;
  const settings = viewer ? toClientSettings(await getViewerSettings(viewer.id)) : null;

  if (!isPlayable(game)) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0e141b] p-6">
        <div className="max-w-md rounded-[2px] bg-[#1b2838] p-6 text-center shadow-2xl">
          <h1 className="mb-2 text-xl text-white">{game.title} can&apos;t be played in the browser</h1>
          <p className="mb-4 text-sm text-gd-muted">
            {game.adapter === "none" ? (game.launchError ?? "No compatible browser build is published for this game.") : game.launchStatus === "failed" ? `The hosted build failed its launch test: ${game.launchError}` : "Its build is still being installed."}
          </p>
          <Link href={`/game/${game.slug}`} className="gd-btn gd-btn-blue">Back to {game.title}</Link>
        </div>
      </div>
    );
  }

  const adapter = getAdapter(game.adapter);
  return (
    <GamePlayer
      game={{ id: game.id, slug: game.slug, title: game.title, kind: game.kind, platform: game.platform, controls: game.controls?.items ?? [], touch: game.browserCompat?.touch ?? false }}
      src={`${gameOrigin(game.slug)}/${entryPath(game.launchConfig)}`}
      origin={new URL(gameOrigin(game.slug)).origin}
      sandbox={adapter.sandbox}
      allow={adapter.allow}
      touchOverlay={adapter.touchControls === "overlay"}
      version={currentVersion?.version ?? null}
      sizeBytes={currentVersion?.sizeBytes ?? null}
      signedIn={!!viewer}
      capsule={card.art.capsule}
      prefs={{
        volume: settings?.masterVolume ?? 80,
        muteInBackground: settings?.muteInBackground ?? true,
        ...(settings?.playerPrefs ?? { autoFullscreen: false, showFps: false, pauseOnBlur: true, confirmExit: false, touchControls: "auto" }),
      }}
      externalAllowed={env.gameHostAllowExternal}
    />
  );
}
