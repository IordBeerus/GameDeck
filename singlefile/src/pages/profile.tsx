import { Pencil, ThumbsDown, ThumbsUp, Undo2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { BY_SLUG } from "../data";
import { actions, useStore } from "../store";
import { Avatar, cn, Dialog, EmptyState, formatDuration, GameArt, Link, Page, plural, timeAgo, useToast } from "../ui";

export function ProfilePage({ params }: { params: URLSearchParams }) {
  const profile = useStore((s) => s.profile);
  const library = useStore((s) => s.library);
  const reviews = useStore((s) => s.reviews);
  const sessions = useStore((s) => s.sessions);
  const wishlist = useStore((s) => s.wishlist);
  const notInterested = useStore((s) => s.notInterested);
  const [editing, setEditing] = useState(false);
  const section = params.get("section");
  useEffect(() => {
    if (section) window.setTimeout(() => document.getElementById(section)?.scrollIntoView({ behavior: "smooth" }), 50);
  }, [section]);

  const entries = Object.entries(library).filter(([slug]) => BY_SLUG.has(slug));
  const total = entries.reduce((n, [, e]) => n + e.playSeconds, 0);
  const most = useMemo(() => [...entries].filter(([, e]) => e.playSeconds > 0).sort((a, b) => b[1].playSeconds - a[1].playSeconds).slice(0, 5), [library]);
  const reviewList = Object.entries(reviews).filter(([slug]) => BY_SLUG.has(slug)).sort((a, b) => b[1].updatedAt.localeCompare(a[1].updatedAt));

  return (
    <div className="min-h-[calc(100vh-88px)] bg-[radial-gradient(ellipse_at_top,#2a3a52_0%,#1b2838_55%)]">
      <Page className="py-6">
        <div className="mb-6 flex flex-wrap items-center gap-5 bg-black/30 p-5">
          <Avatar name={profile.name} color={profile.color} size={128} />
          <div className="min-w-0 flex-1">
            <h1 className="text-[26px] text-white">{profile.name}</h1>
            {profile.bio ? <p className="mt-1 whitespace-pre-wrap text-[13px] text-gd-text">{profile.bio}</p> : <p className="mt-1 text-[13px] text-gd-dim">No bio yet.</p>}
            <p className="mt-2 text-[12px] text-gd-dim">Your profile lives only in this browser. Friends, messages and public profiles need the online GameDeck.</p>
          </div>
          <button className="gd-btn gd-btn-dark" onClick={() => setEditing(true)}><Pencil className="h-4 w-4" /> Edit profile</button>
        </div>

        <div className="grid grid-cols-1 gap-6 md:grid-cols-[minmax(0,1fr)_260px]">
          <div className="space-y-6">
            <section className="bg-black/25 p-4">
              <h2 className="gd-section-title mb-3">Recent activity</h2>
              {sessions.length === 0 ? (
                <p className="text-[13px] text-gd-muted">Play a game and it will show up here.</p>
              ) : (
                <ul className="space-y-2">
                  {sessions.slice(0, 8).map((s) => {
                    const g = BY_SLUG.get(s.slug);
                    if (!g) return null;
                    return (
                      <li key={s.startedAt} className="flex items-center gap-3">
                        <Link to={`/game/${g.slug}`} className="h-[45px] w-[96px] shrink-0 overflow-hidden"><GameArt game={g} size="sm" /></Link>
                        <div className="min-w-0 flex-1">
                          <Link to={`/game/${g.slug}`} className="block truncate text-[14px] text-white hover:text-gd-link">{g.title}</Link>
                          <p className="text-[11px] text-gd-muted">{formatDuration(s.seconds)} · {timeAgo(s.startedAt)}</p>
                        </div>
                        <span className="text-[12px] text-gd-dim">{formatDuration(library[g.slug]?.playSeconds ?? 0)} total</span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            <section id="reviews" className="scroll-mt-24 bg-black/25 p-4">
              <h2 className="gd-section-title mb-3">Your reviews ({reviewList.length})</h2>
              {reviewList.length === 0 ? (
                <p className="text-[13px] text-gd-muted">Write a review from any game's page. Reviews are private notes in this file.</p>
              ) : (
                <ul className="space-y-3">
                  {reviewList.map(([slug, r]) => {
                    const g = BY_SLUG.get(slug)!;
                    return (
                      <li key={slug} className="flex gap-3 border-b border-white/5 pb-3">
                        <Link to={`/game/${slug}`} className="h-[45px] w-[96px] shrink-0 overflow-hidden"><GameArt game={g} size="sm" /></Link>
                        <div className="min-w-0">
                          <Link to={`/game/${slug}`} className="text-[14px] text-white hover:text-gd-link">{g.title}</Link>
                          <p className={cn("flex items-center gap-1 text-[12px]", r.recommended ? "text-gd-pos" : "text-gd-neg")}>
                            {r.recommended ? <ThumbsUp className="h-3.5 w-3.5" /> : <ThumbsDown className="h-3.5 w-3.5" />} {r.recommended ? "Recommended" : "Not recommended"} · {timeAgo(r.updatedAt)}
                          </p>
                          {r.text && <p className="mt-1 line-clamp-3 text-[13px] text-gd-text">{r.text}</p>}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            {notInterested.length > 0 && (
              <section className="bg-black/25 p-4">
                <h2 className="gd-section-title mb-3">Not interested ({notInterested.length})</h2>
                <ul className="flex flex-wrap gap-2">
                  {notInterested.map((slug) => {
                    const g = BY_SLUG.get(slug);
                    if (!g) return null;
                    return (
                      <li key={slug}>
                        <button className="gd-btn gd-btn-dark min-h-[28px] text-[12px]" onClick={() => actions.undoNotInterested(slug)} title="Show this game in recommendations again">
                          <Undo2 className="h-3.5 w-3.5" /> {g.title}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}
          </div>

          <aside className="space-y-4">
            <div className="bg-black/25 p-4">
              <h2 className="mb-3 text-[12px] uppercase tracking-wider text-gd-muted">Stats</h2>
              <dl className="space-y-2 text-[13px]">
                <div className="flex justify-between"><dt className="text-gd-muted">Games</dt><dd className="text-white"><Link to="/library" className="hover:text-gd-link">{entries.length}</Link></dd></div>
                <div className="flex justify-between"><dt className="text-gd-muted">Play time</dt><dd className="text-white">{formatDuration(total)}</dd></div>
                <div className="flex justify-between"><dt className="text-gd-muted">Reviews</dt><dd className="text-white">{reviewList.length}</dd></div>
                <div className="flex justify-between"><dt className="text-gd-muted">Wishlist</dt><dd className="text-white"><Link to="/wishlist" className="hover:text-gd-link">{Object.keys(wishlist).length}</Link></dd></div>
              </dl>
            </div>
            <div className="bg-black/25 p-4">
              <h2 className="mb-3 text-[12px] uppercase tracking-wider text-gd-muted">Most played</h2>
              {most.length === 0 ? (
                <p className="text-[13px] text-gd-muted">Nothing yet.</p>
              ) : (
                <ol className="space-y-2">
                  {most.map(([slug, e]) => (
                    <li key={slug} className="flex items-center justify-between gap-2 text-[13px]">
                      <Link to={`/library?game=${slug}`} className="truncate text-gd-text hover:text-white">{BY_SLUG.get(slug)!.title}</Link>
                      <span className="shrink-0 text-gd-dim">{formatDuration(e.playSeconds)}</span>
                    </li>
                  ))}
                </ol>
              )}
            </div>
            <div className="bg-black/25 p-4 text-[12px] text-gd-muted">
              <p>{plural(entries.filter(([, e]) => e.favorite).length, "favorite")} · {plural(entries.filter(([, e]) => e.hidden).length, "hidden game")}</p>
              <Link to="/settings" className="mt-2 inline-block text-gd-link hover:text-white">Export or move your data</Link>
            </div>
          </aside>
        </div>
        {entries.length === 0 && reviewList.length === 0 && (
          <div className="mt-6">
            <EmptyState title="Nothing here yet" action={<Link to="/" className="gd-btn gd-btn-blue">Find a game</Link>}>Your play time, reviews and favorites will appear on this page.</EmptyState>
          </div>
        )}
      </Page>
      <EditProfile open={editing} onClose={() => setEditing(false)} />
    </div>
  );
}

function EditProfile({ open, onClose }: { open: boolean; onClose: () => void }) {
  const profile = useStore((s) => s.profile);
  const [name, setName] = useState(profile.name);
  const [bio, setBio] = useState(profile.bio);
  const [color, setColor] = useState(profile.color);
  const toast = useToast();
  useEffect(() => {
    if (open) {
      setName(profile.name);
      setBio(profile.bio);
      setColor(profile.color);
    }
  }, [open, profile]);
  return (
    <Dialog open={open} onClose={onClose} title="Edit profile">
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          actions.setProfile({ name: name.trim().slice(0, 32) || "Player", bio: bio.trim().slice(0, 300), color });
          toast("Profile saved");
          onClose();
        }}
      >
        <div className="flex items-center gap-3">
          <Avatar name={name || "Player"} color={color} size={64} />
          <div className="flex-1">
            <label htmlFor="avatar-color" className="gd-label">Avatar color</label>
            <input id="avatar-color" type="range" min={0} max={359} value={color} onChange={(e) => setColor(Number(e.target.value))} className="w-full accent-[#66c0f4]" />
          </div>
        </div>
        <div>
          <label htmlFor="p-name" className="gd-label">Display name</label>
          <input id="p-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={32} className="gd-input" required />
        </div>
        <div>
          <label htmlFor="p-bio" className="gd-label">Bio</label>
          <textarea id="p-bio" value={bio} onChange={(e) => setBio(e.target.value)} maxLength={300} rows={3} className="gd-input" />
          <p className="mt-1 text-right text-[11px] text-gd-dim">{bio.length}/300</p>
        </div>
        <div className="flex justify-end gap-2">
          <button type="button" className="gd-btn gd-btn-dark" onClick={onClose}>Cancel</button>
          <button className="gd-btn gd-btn-green">Save</button>
        </div>
      </form>
    </Dialog>
  );
}
