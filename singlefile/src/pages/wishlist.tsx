import { ArrowDown, ArrowUp, Heart, Trash } from "lucide-react";
import { useState } from "react";
import { GameRow, PlayButton } from "../components/cards";
import { BY_SLUG } from "../data";
import { actions, useStore } from "../store";
import { EmptyState, formatDate, Link, Page, useToast } from "../ui";

export function WishlistPage() {
  const wishlist = useStore((s) => s.wishlist);
  const profile = useStore((s) => s.profile);
  const [sort, setSort] = useState<"order" | "added" | "title">("order");
  const toast = useToast();
  const rows = Object.entries(wishlist)
    .map(([slug, w]) => ({ game: BY_SLUG.get(slug), ...w }))
    .filter((r) => r.game)
    .sort((a, b) => (sort === "order" ? a.order - b.order : sort === "added" ? b.addedAt.localeCompare(a.addedAt) : a.game!.title.localeCompare(b.game!.title)));
  return (
    <Page>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-[26px] font-normal text-white">{profile.name}'s wishlist</h1>
        {rows.length > 1 && (
          <label className="flex items-center gap-2 text-[13px] text-gd-muted">
            Sort by
            <select value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} className="gd-input h-[30px] w-auto py-0">
              <option value="order">Your order</option>
              <option value="added">Date added</option>
              <option value="title">Name</option>
            </select>
          </label>
        )}
      </div>
      {rows.length === 0 ? (
        <EmptyState icon={<Heart className="h-8 w-8" />} title="Your wishlist is empty" action={<Link to="/queue" className="gd-btn gd-btn-blue">Open the discovery queue</Link>}>
          Add games from their store page to keep track of what you want to play next.
        </EmptyState>
      ) : (
        <ol className="space-y-1.5">
          {rows.map((r, i) => (
            <li key={r.game!.slug} className="flex items-stretch gap-2">
              {sort === "order" && (
                <div className="flex w-9 shrink-0 flex-col items-center justify-center gap-1 bg-black/20 text-[13px] text-gd-muted">
                  <button onClick={() => actions.moveWishlist(r.game!.slug, -1)} disabled={i === 0} className="rounded-[2px] p-0.5 hover:bg-white/10 hover:text-white disabled:opacity-30" aria-label={`Move ${r.game!.title} up`}><ArrowUp className="h-4 w-4" /></button>
                  <span>{i + 1}</span>
                  <button onClick={() => actions.moveWishlist(r.game!.slug, 1)} disabled={i === rows.length - 1} className="rounded-[2px] p-0.5 hover:bg-white/10 hover:text-white disabled:opacity-30" aria-label={`Move ${r.game!.title} down`}><ArrowDown className="h-4 w-4" /></button>
                </div>
              )}
              <div className="min-w-0 flex-1">
                <GameRow
                  game={r.game!}
                  extra={<p className="mt-1 text-[11px] text-gd-dim">Added {formatDate(r.addedAt)}</p>}
                  right={
                    <>
                      <PlayButton game={r.game!} />
                      <button
                        className="flex items-center gap-1 text-[12px] text-gd-muted hover:text-white"
                        onClick={() => {
                          actions.toggleWishlist(r.game!.slug);
                          toast(`Removed ${r.game!.title} from your wishlist`);
                        }}
                      >
                        <Trash className="h-3.5 w-3.5" /> Remove
                      </button>
                    </>
                  }
                />
              </div>
            </li>
          ))}
        </ol>
      )}
    </Page>
  );
}
