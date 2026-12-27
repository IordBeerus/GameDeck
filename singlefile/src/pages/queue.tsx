import { ChevronRight, Heart, RotateCcw, ThumbsDown } from "lucide-react";
import { useMemo, useState } from "react";
import { PlayButton } from "../components/cards";
import { imageUrl, PLATFORM_LABEL } from "../data";
import { recommend } from "../recommend";
import { actions, getState, useStore } from "../store";
import { cn, EmptyState, GameArt, Link, Page, PlatformBadge, useToast } from "../ui";

export function QueuePage() {
  const [round, setRound] = useState(0);
  return (
    <Queue
      key={round}
      onRestart={() => {
        actions.resetQueue();
        setRound((r) => r + 1);
      }}
    />
  );
}

function Queue({ onRestart }: { onRestart: () => void }) {
  const notInterested = useStore((s) => s.notInterested);
  const wishlist = useStore((s) => s.wishlist);
  const toast = useToast();
  // The queue is fixed when the page opens, so it doesn't reshuffle while you go through it.
  const [queue] = useState(() =>
    recommend(getState(), 50)
      .filter((r) => !getState().queueSeen.includes(r.game.slug))
      .slice(0, 12),
  );
  const [i, setI] = useState(0);
  const current = queue[i];
  const remaining = useMemo(() => queue.length - i, [queue.length, i]);

  const next = (choice: "seen" | "not-interested") => {
    if (!current) return;
    actions.queue(current.game.slug, choice);
    if (choice === "not-interested") toast(`You won't see ${current.game.title} in recommendations`);
    setI(i + 1);
  };

  return (
    <Page>
      <h1 className="mb-1 text-[26px] font-normal text-white">Your discovery queue</h1>
      <p className="mb-4 text-[13px] text-gd-muted">Games you don't have yet, picked from what you play in this browser. Go through them one at a time.</p>
      {!current ? (
        <EmptyState
          title={queue.length ? "You've reached the end of your queue" : "Nothing new to show"}
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <button className="gd-btn gd-btn-blue" onClick={onRestart}>
                <RotateCcw className="h-4 w-4" /> Start a new queue
              </button>
              <Link to="/browse" className="gd-btn gd-btn-dark">Browse all games</Link>
            </div>
          }
        >
          {queue.length ? "Start again to see the games you skipped." : "You've seen every game you don't own yet, or marked it as not interesting."}
          {notInterested.length > 0 && <span className="mt-1 block">{notInterested.length} game{notInterested.length === 1 ? " is" : "s are"} marked as not interesting; you can undo that on your profile.</span>}
        </EmptyState>
      ) : (
        <div className="grid grid-cols-1 gap-4 bg-black/25 p-4 md:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
          <div className="aspect-video overflow-hidden">
            <GameArt game={current.game} src={imageUrl(current.game.screenshots[0]?.id)} size="lg" />
          </div>
          <div className="flex flex-col">
            <p className="text-[12px] text-gd-muted">{i + 1} of {queue.length} · {remaining - 1} left</p>
            <h2 className="mt-1 text-[24px] leading-tight text-white">{current.game.title}</h2>
            <p className="mt-1 flex items-center gap-2 text-[12px] text-gd-muted"><PlatformBadge platform={current.game.platform} /> {PLATFORM_LABEL[current.game.platform]} · {current.game.developer}</p>
            <p className="mt-3 text-[13px] text-gd-text">{current.game.shortDescription}</p>
            <p className="mt-3 rounded-[2px] bg-gd-tagbg px-2 py-1 text-[12px] text-gd-tag">{current.reason}</p>
            <div className="mt-3 flex flex-wrap gap-1">
              {current.game.tags.slice(0, 5).map((t) => (
                <span key={t.slug} className="gd-tag">{t.name}</span>
              ))}
            </div>
            <div className="mt-auto flex flex-wrap gap-2 pt-4">
              <PlayButton game={current.game} />
              <button
                className={cn("gd-btn", wishlist[current.game.slug] ? "gd-btn-soft" : "gd-btn-dark")}
                onClick={() => {
                  if (!wishlist[current.game.slug]) {
                    actions.toggleWishlist(current.game.slug);
                    toast(`Added ${current.game.title} to your wishlist`);
                  }
                  next("seen");
                }}
              >
                <Heart className="h-4 w-4" /> {wishlist[current.game.slug] ? "On wishlist · next" : "Wishlist and next"}
              </button>
              <button className="gd-btn gd-btn-dark" onClick={() => next("not-interested")}><ThumbsDown className="h-4 w-4" /> Not interested</button>
              <button className="gd-btn gd-btn-blue" onClick={() => next("seen")}>Next <ChevronRight className="h-4 w-4" /></button>
            </div>
            <Link to={`/game/${current.game.slug}`} className="mt-2 text-[12px] text-gd-link hover:text-white">Open the store page</Link>
          </div>
        </div>
      )}
    </Page>
  );
}
