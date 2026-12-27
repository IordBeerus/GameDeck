import Link from "next/link";
import { Suspense } from "react";
import { LibraryShell } from "@/components/library/library-shell";
import { EmptyState } from "@/components/ui/misc";
import { getLibrary, listCollections } from "@/server/modules/library";
import { getViewer } from "@/server/session";

export const dynamic = "force-dynamic";

export default async function LibraryLayout({ children }: { children: React.ReactNode }) {
  const viewer = await getViewer();
  if (!viewer) {
    return (
      <div className="gd-library-bg min-h-[70vh] p-6">
        <div className="mx-auto max-w-2xl pt-10">
          <EmptyState
            title="Sign in to see your library"
            action={
              <div className="flex gap-2">
                <Link href="/login?next=/library" className="gd-btn gd-btn-blue">Sign in</Link>
                <Link href="/register" className="gd-btn gd-btn-dark">Create account</Link>
              </div>
            }
          >
            Your library keeps the games you add, your playtime, favorites and collections across devices. You can still play any game as a guest from the store.
          </EmptyState>
        </div>
      </div>
    );
  }
  const [items, collections] = await Promise.all([getLibrary(viewer.id, { includeHidden: false }), listCollections(viewer.id)]);
  return (
    <Suspense>
      <LibraryShell items={items} collections={collections}>
        {children}
      </LibraryShell>
    </Suspense>
  );
}
