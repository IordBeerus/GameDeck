import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { StoreNav } from "@/components/nav/store-nav";
import { EmptyState, PageContainer } from "@/components/ui/misc";
import { WishlistView } from "@/components/wishlist/wishlist-view";
import { getFacets } from "@/server/modules/catalog/queries";
import { getWishlist } from "@/server/modules/library";
import { getViewer } from "@/server/session";

export const metadata: Metadata = { title: "Wishlist" };
export const dynamic = "force-dynamic";

export default async function WishlistPage() {
  const viewer = await getViewer();
  return (
    <div>
      <Suspense>
        <StoreNav />
      </Suspense>
      <PageContainer>
        <h1 className="mb-4 font-[family-name:var(--font-display)] text-[26px] uppercase tracking-wide text-white">{viewer ? `${viewer.name}'s wishlist` : "Wishlist"}</h1>
        {viewer ? (
          <WishlistView initial={await getWishlist(viewer.id)} genres={(await getFacets()).genres} />
        ) : (
          <EmptyState title="Sign in to keep a wishlist" action={<Link href="/login?next=/wishlist" className="gd-btn gd-btn-blue">Sign in</Link>}>
            Save games you want to try. GameDeck notifies you when a wishlisted game becomes playable in your browser.
          </EmptyState>
        )}
      </PageContainer>
    </div>
  );
}
