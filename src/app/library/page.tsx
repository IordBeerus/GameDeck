import type { Metadata } from "next";
import { Suspense } from "react";
import { LibraryHome } from "@/components/library/library-home";
import { getLibrary, listCollections } from "@/server/modules/library";
import { getViewer, getViewerSettings } from "@/server/session";

export const metadata: Metadata = { title: "Library" };
export const dynamic = "force-dynamic";

export default async function LibraryPage() {
  const viewer = await getViewer();
  if (!viewer) return null; // layout renders the sign-in prompt
  const [items, collections, settings] = await Promise.all([getLibrary(viewer.id), listCollections(viewer.id), getViewerSettings(viewer.id)]);
  return (
    <Suspense>
      <LibraryHome items={items} collections={collections} defaultView={settings.defaultLibraryView === "list" ? "list" : "grid"} />
    </Suspense>
  );
}
