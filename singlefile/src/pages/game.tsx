import { ChevronLeft, ChevronRight, CodeXml, Download, FileText, Gamepad2, Keyboard, Monitor, MousePointer, Pencil, Smartphone, ThumbsDown, ThumbsUp, Trash2, Volume2, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { GameCard, LibraryButton, PlayButton, WishlistButton } from "../components/cards";
import { BY_SLUG, facets, imageUrl, PLATFORM_LABEL, type Game } from "../data";
import { related } from "../recommend";
import { actions, useStore } from "../store";
import { bytes, cn, Dialog, downloadFile, EmptyState, formatDate, formatDuration, GameArt, Link, navigate, Notice, Page, PlatformBadge, SectionHeading, timeAgo, useConfirm, useToast } from "../ui";
import { deleteUserGames, exportUserGame, removeUserScreenshot, updateUserGame } from "../usergames";
import { slugify } from "@/server/modules/metadata/build";

export function GamePage({ slug }: { slug: string }) {
  const game = BY_SLUG.get(slug);
  useEffect(() => {
    if (game) actions.viewed(game.slug);
    document.title = game ? `${game.title} · GameDeck` : "GameDeck";
    return () => {
      document.title = "GameDeck";
    };
  }, [game]);
  if (!game) {
    return (
      <Page className="py-10">
        <EmptyState title="This game isn't in this file" action={<Link to="/browse" className="gd-btn gd-btn-blue">Browse games</Link>}>
          It may have been added to GameDeck after this file was made, or it was a game added in another browser. Games you add are saved in the browser you added them in.
        </EmptyState>
      </Page>
    );
  }
  return <GameDetail game={game} />;
}

function GameDetail({ game }: { game: Game }) {
  const entry = useStore((s) => s.library[game.slug]);
  const [licenseOpen, setLicenseOpen] = useState(false);
  const more = useMemo(() => related(game), [game]);
  const firstGenre = game.genres[0];
  const added = game.userAdded;
  return (
    <Page>
      <nav className="mb-1 text-[12px] text-gd-muted" aria-label="Breadcrumb">
        <Link to="/browse" className="hover:text-white">All games</Link>
        {" > "}
        <Link to={`/browse?platform=${game.platform === "web" ? "html5" : game.platform}`} className="hover:text-white">{PLATFORM_LABEL[game.platform]}</Link>
        {firstGenre && (
          <>
            {" > "}
            <Link to={`/browse?genre=${firstGenre.slug}`} className="hover:text-white">{firstGenre.name}</Link>
          </>
        )}
        {" > "}
        <span className="text-gd-text">{game.title}</span>
      </nav>
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[26px] font-normal leading-tight text-white md:text-[30px]">{game.title}</h1>
          {added && <p className="mt-1 inline-block rounded-[2px] bg-[#1f3b54] px-2 py-0.5 text-[12px] text-gd-text">Added by you · saved in this browser</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          <WishlistButton game={game} />
          <LibraryButton game={game} />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 bg-black/20 p-0 md:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)] md:p-4">
        <Gallery game={game} />
        <div className="flex flex-col gap-3 p-3 md:p-0">
          <div className="aspect-[460/215] w-full overflow-hidden">
            <GameArt game={game} />
          </div>
          <p className="text-[13px] leading-relaxed text-gd-text">{game.shortDescription}</p>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-[12px]">
            <dt className="uppercase text-gd-dim">Developer</dt>
            <dd>{game.developerUrl ? <a href={game.developerUrl} target="_blank" rel="noopener noreferrer" className="gd-link">{game.developer}</a> : <span className="text-gd-link">{game.developer}</span>}</dd>
            <dt className="uppercase text-gd-dim">Platform</dt>
            <dd className="flex items-center gap-1.5 text-gd-text"><PlatformBadge platform={game.platform} /> {game.kind === "retro" ? "Runs in a built-in emulator" : "Runs in your browser"}</dd>
            {game.releaseDate && (
              <>
                <dt className="uppercase text-gd-dim">Released</dt>
                <dd className="text-gd-text">{formatDate(game.releaseDate)}</dd>
              </>
            )}
            {game.repo.pushedAt && (
              <>
                <dt className="uppercase text-gd-dim">Last updated</dt>
                <dd className="text-gd-text">{formatDate(game.repo.pushedAt)}</dd>
              </>
            )}
            <dt className="uppercase text-gd-dim">License</dt>
            <dd>
              <button onClick={() => setLicenseOpen(true)} className="gd-link text-left">{game.license.name ?? game.license.spdx ?? "See source"}</button>
            </dd>
          </dl>
          {game.tags.length > 0 && (
            <div>
              <p className="mb-1 text-[12px] text-gd-dim">{added?.source === "file" ? "Tags:" : "Tags from the repository and catalog metadata:"}</p>
              <div className="flex flex-wrap gap-1">
                {game.tags.map((t) => (
                  <Link key={t.slug} to={`/browse?tag=${t.slug}`} className="gd-tag">{t.name}</Link>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="mt-5 grid grid-cols-1 gap-6 md:grid-cols-[minmax(0,1fr)_300px]">
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-[2px] bg-gradient-to-r from-[rgba(103,193,245,.25)] to-[rgba(103,193,245,.08)] p-4">
            <div>
              <p className="text-[20px] text-white">Play {game.title}</p>
              <p className="text-[12px] text-gd-text">
                {game.playable
                  ? entry?.playSeconds
                    ? `You've played ${formatDuration(entry.playSeconds)} · last played ${timeAgo(entry.lastPlayedAt)}`
                    : added
                      ? "Plays offline from this browser"
                      : "Free and open source · plays offline from this file"
                  : "Listed for reference"}
              </p>
            </div>
            <div className="flex items-center gap-2">
              {!added && <span className="rounded-[2px] bg-black px-2 py-1 text-[13px] text-[#beee11]">Free</span>}
              <PlayButton game={game} size="lg" label={entry?.playSeconds ? "Play again" : "Play now"} />
            </div>
          </div>
          {!game.playable && <Notice tone="warn">{game.unplayableReason}</Notice>}

          <section>
            <SectionHeading title="About this game" />
            {game.descriptionHtml.trim() ? (
              <div className="gd-prose" dangerouslySetInnerHTML={{ __html: game.descriptionHtml }} />
            ) : (
              <p className="text-[14px] text-gd-muted">{added?.source === "file" ? "No description was given when this game was added." : "The repository has no description."}</p>
            )}
            <p className="mt-2 text-[11px] text-gd-dim">
              {added?.source === "file"
                ? "Description entered when the game was added."
                : "Text from the repository README. Images from the README appear in the gallery above when they could be included."}
            </p>
          </section>

          <Controls game={game} />
          <Requirements game={game} />
          <YourReview game={game} />
        </div>

        <aside className="space-y-4">
          {added && <AddedGameBox game={game} />}
          <SideBox title="Source and license">
            <p className="text-[13px] text-gd-text">{game.license.name ?? game.license.spdx ?? "License not recorded"}</p>
            {game.license.note && <p className="mt-1 text-[12px] text-gd-muted">{game.license.note}</p>}
            <div className="mt-2 flex flex-wrap gap-1.5">
              <button onClick={() => setLicenseOpen(true)} className="gd-btn gd-btn-soft min-h-[28px] text-[12px]"><FileText className="h-3.5 w-3.5" /> License text</button>
              {game.repo.url && <a href={game.repo.url} target="_blank" rel="noopener noreferrer" className="gd-btn gd-btn-soft min-h-[28px] text-[12px]"><CodeXml className="h-3.5 w-3.5" /> Source code</a>}
              {game.repo.url && game.version && (game.version.commit || game.version.ref) && (
                <a href={`${game.repo.url}/tree/${encodeURIComponent(game.version.commit ?? game.version.ref ?? "")}`} target="_blank" rel="noopener noreferrer" className="gd-btn gd-btn-soft min-h-[28px] text-[12px]" title="The exact source of the build in this file">
                  <CodeXml className="h-3.5 w-3.5" /> Source of this build ({game.version.commit ? game.version.commit.slice(0, 7) : game.version.ref})
                </a>
              )}
            </div>
            <p className="mt-3 text-[11px] leading-relaxed text-gd-dim">{game.attribution}</p>
          </SideBox>
          {game.repo.url && (
          <SideBox title="Repository">
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[12px]">
              <dt className="text-gd-dim">Name</dt>
              <dd className="truncate"><a href={game.repo.url} target="_blank" rel="noopener noreferrer" className="gd-link">{game.repo.fullName}</a></dd>
              {game.repo.stars != null && (
                <>
                  <dt className="text-gd-dim">Stars</dt>
                  <dd className="text-gd-text">{game.repo.stars.toLocaleString()}</dd>
                </>
              )}
              {game.repo.forks != null && (
                <>
                  <dt className="text-gd-dim">Forks</dt>
                  <dd className="text-gd-text">{game.repo.forks.toLocaleString()}</dd>
                </>
              )}
              {game.repo.language && (
                <>
                  <dt className="text-gd-dim">Language</dt>
                  <dd className="text-gd-text">{game.repo.language}</dd>
                </>
              )}
              {game.repo.createdAt && (
                <>
                  <dt className="text-gd-dim">Created</dt>
                  <dd className="text-gd-text">{formatDate(game.repo.createdAt)}</dd>
                </>
              )}
            </dl>
            {game.repo.archived && <p className="mt-2 text-[12px] text-[#f3d3a3]">The owner has archived this repository (read-only).</p>}
            {game.repo.syncedAt && <p className="mt-2 text-[11px] text-gd-dim">GitHub figures as of {formatDate(game.repo.syncedAt)}.</p>}
          </SideBox>
          )}
          {game.version && (
            <SideBox title={added ? "Build in this browser" : "Build in this file"}>
              <p className="text-[13px] text-gd-text">Version {game.version.label}</p>
              {game.package && <p className="text-[12px] text-gd-muted">{bytes(game.package.rawBytes)} · {game.package.fileCount} files</p>}
              {game.package?.notes.map((n) => (
                <p key={n} className="mt-1 text-[11px] text-gd-dim">{n}</p>
              ))}
            </SideBox>
          )}
          {game.releases.length > 0 && (
            <SideBox title="Releases">
              <ul className="space-y-1 text-[12px]">
                {game.releases.map((r) => (
                  <li key={r.tag} className="flex justify-between gap-2">
                    <a href={`${game.repo.url}/releases/tag/${encodeURIComponent(r.tag)}`} target="_blank" rel="noopener noreferrer" className="gd-link truncate">{r.name || r.tag}</a>
                    <span className="shrink-0 text-gd-dim">{formatDate(r.publishedAt)}</span>
                  </li>
                ))}
              </ul>
            </SideBox>
          )}
          {game.contributors.length > 0 && (
            <SideBox title="Contributors">
              <ul className="space-y-1 text-[12px]">
                {game.contributors.map((c) => (
                  <li key={c.login} className="flex justify-between gap-2">
                    <a href={`https://github.com/${c.login}`} target="_blank" rel="noopener noreferrer" className="gd-link truncate">{c.login}</a>
                    <span className="text-gd-dim">{c.contributions.toLocaleString()} commits</span>
                  </li>
                ))}
              </ul>
            </SideBox>
          )}
        </aside>
      </div>

      {more.length > 0 && (
        <section className="mt-10">
          <SectionHeading title="More like this" />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {more.map((g, i) => (
              <GameCard key={g.slug} game={g} previewSide={i % 3 === 2 ? "left" : "right"} />
            ))}
          </div>
        </section>
      )}

      <Dialog open={licenseOpen} onClose={() => setLicenseOpen(false)} title={`${game.title}: license`} wide>
        <p className="mb-2 text-[14px] text-white">{game.license.name ?? game.license.spdx}</p>
        {game.license.note && <p className="mb-3 text-[13px] text-gd-muted">{game.license.note}</p>}
        {game.license.text ? (
          <pre className="max-h-[55vh] overflow-auto whitespace-pre-wrap rounded-[2px] bg-black/40 p-3 font-mono text-[12px] leading-relaxed text-gd-text">{game.license.text}</pre>
        ) : (
          <p className="text-[13px] text-gd-muted">
            {game.repo.url ? (
              <>
                The license text wasn't recorded. <a href={game.repo.url} target="_blank" rel="noopener noreferrer" className="gd-link">See the repository</a>.
              </>
            ) : (
              "No license file was included with this game."
            )}
          </p>
        )}
      </Dialog>
    </Page>
  );
}

function SideBox({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="bg-black/20 p-3">
      <h2 className="mb-2 text-[12px] uppercase tracking-wider text-gd-muted">{title}</h2>
      {children}
    </div>
  );
}

function Gallery({ game }: { game: Game }) {
  const shots = game.screenshots;
  const [i, setI] = useState(0);
  const [open, setOpen] = useState(false);
  useEffect(() => setI(0), [game.slug]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") setI((x) => (x + 1) % shots.length);
      if (e.key === "ArrowLeft") setI((x) => (x - 1 + shots.length) % shots.length);
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, shots.length]);
  if (!shots.length) {
    return (
      <div className="aspect-video w-full">
        <GameArt game={game} src={null} size="lg" />
      </div>
    );
  }
  const shot = shots[i];
  const pixel = game.platform !== "web";
  return (
    <div>
      <button onClick={() => setOpen(true)} className="block aspect-video w-full overflow-hidden bg-black" aria-label={`Open screenshot ${i + 1} of ${shots.length} full size`}>
        <img src={imageUrl(shot.id) ?? ""} alt={`${game.title} screenshot ${i + 1}`} className={cn("h-full w-full object-contain", pixel && "gd-pixel")} />
      </button>
      <p className="mt-1 truncate text-[11px] text-gd-dim">{shot.caption}</p>
      {shots.length > 1 && (
        <div className="mt-1.5 flex gap-1.5 overflow-x-auto pb-1" role="tablist" aria-label="Screenshots">
          {shots.map((s, j) => (
            <button key={s.id} role="tab" aria-selected={i === j} onClick={() => setI(j)} className={cn("h-[54px] w-[96px] shrink-0 overflow-hidden border-2", i === j ? "border-white" : "border-transparent opacity-70 hover:opacity-100")} aria-label={`Screenshot ${j + 1}`}>
              <img src={imageUrl(s.id) ?? ""} alt="" className={cn("h-full w-full object-cover", pixel && "gd-pixel")} />
            </button>
          ))}
        </div>
      )}
      {open && (
        <div className="fixed inset-0 z-[95] flex items-center justify-center bg-black/90 p-4" role="dialog" aria-modal="true" aria-label="Screenshot viewer" onClick={() => setOpen(false)}>
          <img src={imageUrl(shot.id) ?? ""} alt={`${game.title} screenshot ${i + 1}`} className={cn("max-h-[85vh] max-w-full object-contain", pixel && "gd-pixel")} onClick={(e) => e.stopPropagation()} />
          <button className="absolute right-4 top-4 rounded-[2px] p-2 text-white hover:bg-white/10" onClick={() => setOpen(false)} aria-label="Close"><X className="h-6 w-6" /></button>
          {shots.length > 1 && (
            <>
              <button className="absolute left-2 top-1/2 -translate-y-1/2 p-2 text-white hover:bg-white/10" onClick={(e) => { e.stopPropagation(); setI((i - 1 + shots.length) % shots.length); }} aria-label="Previous screenshot"><ChevronLeft className="h-8 w-8" /></button>
              <button className="absolute right-2 top-1/2 -translate-y-1/2 p-2 text-white hover:bg-white/10" onClick={(e) => { e.stopPropagation(); setI((i + 1) % shots.length); }} aria-label="Next screenshot"><ChevronRight className="h-8 w-8" /></button>
            </>
          )}
          <p className="absolute bottom-3 left-0 right-0 text-center text-[12px] text-gd-muted">{shot.caption} · {i + 1} / {shots.length}</p>
        </div>
      )}
    </div>
  );
}

function Controls({ game }: { game: Game }) {
  const items = game.controls?.items ?? [];
  return (
    <section>
      <SectionHeading title="Controls" />
      {items.length ? (
        <table className="w-full max-w-xl text-[13px]">
          <tbody>
            {items.map((c, i) => (
              <tr key={i} className="border-b border-white/5">
                <td className="py-1.5 pr-4 text-gd-muted">{c.action}</td>
                <td className="py-1.5 text-white">{c.keys}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="text-[13px] text-gd-muted">The repository doesn't document the controls.</p>
      )}
      {game.controls?.notes && <p className="mt-2 text-[12px] text-gd-dim">{game.controls.notes}</p>}
    </section>
  );
}

function Requirements({ game }: { game: Game }) {
  const c = game.compat ?? {};
  const rows = [
    { on: c.keyboard, icon: <Keyboard className="h-4 w-4" />, label: "Keyboard" },
    { on: c.mouse, icon: <MousePointer className="h-4 w-4" />, label: "Mouse" },
    { on: c.touch, icon: <Smartphone className="h-4 w-4" />, label: game.kind === "retro" ? "Touch (on-screen controller)" : "Touch screens" },
    { on: c.gamepad, icon: <Gamepad2 className="h-4 w-4" />, label: "Gamepad" },
    { on: c.audio, icon: <Volume2 className="h-4 w-4" />, label: "Sound" },
    { on: c.webgl, icon: <Monitor className="h-4 w-4" />, label: "Needs WebGL (3D graphics)" },
    { on: c.wasm, icon: <Monitor className="h-4 w-4" />, label: "Needs WebAssembly" },
  ].filter((r) => r.on);
  return (
    <section>
      <SectionHeading title="Works with" />
      {rows.length ? (
        <ul className="grid gap-1.5 text-[13px] text-gd-text sm:grid-cols-2">
          {rows.map((r) => (
            <li key={r.label} className="flex items-center gap-2"><span className="text-gd-link">{r.icon}</span>{r.label}</li>
          ))}
        </ul>
      ) : (
        <p className="text-[13px] text-gd-muted">Not recorded.</p>
      )}
      <p className="mt-2 text-[12px] text-gd-dim">Needs a current version of Chrome, Edge, Firefox or Safari. No installation or internet connection needed.</p>
    </section>
  );
}

function YourReview({ game }: { game: Game }) {
  const review = useStore((s) => s.reviews[game.slug]);
  const played = useStore((s) => s.library[game.slug]?.playSeconds ?? 0);
  const [editing, setEditing] = useState(false);
  const [rec, setRec] = useState<boolean | null>(review?.recommended ?? null);
  const [text, setText] = useState(review?.text ?? "");
  const toast = useToast();
  useEffect(() => {
    setRec(review?.recommended ?? null);
    setText(review?.text ?? "");
  }, [review, game.slug]);
  const showForm = editing || !review;
  return (
    <section>
      <SectionHeading title="Your review" />
      <p className="-mt-1 mb-3 text-[12px] text-gd-dim">Reviews in this file are private notes saved in this browser. Sharing reviews with other players needs the online GameDeck.</p>
      {showForm ? (
        <form
          className="space-y-2 bg-black/20 p-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (rec === null) return;
            actions.saveReview(game.slug, { recommended: rec, text: text.trim().slice(0, 5000) });
            setEditing(false);
            toast("Review saved");
          }}
        >
          <p className="text-[13px] text-gd-text">Do you recommend this game?{played > 0 && <span className="ml-2 text-gd-dim">({formatDuration(played)} played)</span>}</p>
          <div className="flex gap-2">
            <button type="button" onClick={() => setRec(true)} className={cn("gd-btn", rec === true ? "gd-btn-blue" : "gd-btn-dark")} aria-pressed={rec === true}><ThumbsUp className="h-4 w-4" /> Yes</button>
            <button type="button" onClick={() => setRec(false)} className={cn("gd-btn", rec === false ? "gd-btn-danger" : "gd-btn-dark")} aria-pressed={rec === false}><ThumbsDown className="h-4 w-4" /> No</button>
          </div>
          <label htmlFor="review-text" className="gd-label">Review (optional)</label>
          <textarea id="review-text" value={text} onChange={(e) => setText(e.target.value)} rows={4} maxLength={5000} className="gd-input" placeholder="What did you like or dislike?" />
          <div className="flex justify-end gap-2">
            {review && <button type="button" className="gd-btn gd-btn-dark" onClick={() => setEditing(false)}>Cancel</button>}
            <button className="gd-btn gd-btn-green" disabled={rec === null}>Save review</button>
          </div>
        </form>
      ) : (
        <div className="bg-black/20 p-3">
          <p className={cn("flex items-center gap-2 text-[15px]", review.recommended ? "text-gd-pos" : "text-gd-neg")}>
            {review.recommended ? <ThumbsUp className="h-5 w-5" /> : <ThumbsDown className="h-5 w-5" />}
            {review.recommended ? "Recommended" : "Not recommended"}
          </p>
          {review.text && <p className="mt-2 whitespace-pre-wrap text-[13px] text-gd-text">{review.text}</p>}
          <p className="mt-2 text-[11px] text-gd-dim">Saved {timeAgo(review.updatedAt)}</p>
          <div className="mt-2 flex gap-2">
            <button className="gd-btn gd-btn-dark min-h-[28px] text-[12px]" onClick={() => setEditing(true)}>Edit</button>
            <button
              className="gd-btn gd-btn-dark min-h-[28px] text-[12px]"
              onClick={() => {
                actions.saveReview(game.slug, null);
                toast("Review deleted");
              }}
            >
              Delete
            </button>
          </div>
        </div>
      )}
    </section>
  );
}


function AddedGameBox({ game }: { game: Game }) {
  const added = game.userAdded!;
  const toast = useToast();
  const [ask, confirmNode] = useConfirm();
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const rights =
    added.rights === "own"
      ? "You said you made this game."
      : added.rights === "permission"
        ? "You said its owner gave you permission to use it."
        : added.source === "github"
          ? "Its license allows copying; GameDeck checked it when the game was added."
          : "You said its license allows copying it.";
  return (
    <SideBox title="Added by you">
      <p className="text-[12px] text-gd-text">
        Added {formatDate(added.addedAt)} from {added.source === "github" ? "GitHub" : "your computer"} ({added.sourceLabel}).
      </p>
      <p className="mt-1 text-[12px] text-gd-muted">{rights}</p>
      <p className="mt-1 text-[11px] text-gd-dim">Saved in this browser only. It isn't part of GameDeck.html and isn't included in the data export in Settings; download a .zip to keep a copy.</p>
      <div className="mt-2 flex flex-wrap gap-1.5">
        <button className="gd-btn gd-btn-soft min-h-[28px] text-[12px]" onClick={() => setEditing(true)}><Pencil className="h-3.5 w-3.5" /> Edit details</button>
        <button
          className="gd-btn gd-btn-soft min-h-[28px] text-[12px]"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              downloadFile(`${game.slug}.zip`, await exportUserGame(game));
            } catch (e) {
              toast((e as Error).message, "error");
            } finally {
              setBusy(false);
            }
          }}
        >
          <Download className="h-3.5 w-3.5" /> Download .zip
        </button>
        <button
          className="gd-btn gd-btn-dark min-h-[28px] text-[12px]"
          onClick={async () => {
            const ok = await ask(`Remove ${game.title}?`, "This deletes the game's files from this browser, along with your play time, review and saved progress for it. You can add it again later.", "Remove game", true);
            if (!ok) return;
            navigate("/library");
            try {
              await deleteUserGames([added.id]);
              actions.forgetGame(game.slug);
              toast(`${game.title} was removed`);
            } catch (e) {
              toast((e as Error).message, "error");
            }
          }}
        >
          <Trash2 className="h-3.5 w-3.5" /> Remove
        </button>
      </div>
      {editing && <EditAddedGame game={game} onClose={() => setEditing(false)} />}
      {confirmNode}
    </SideBox>
  );
}

function EditAddedGame({ game, onClose }: { game: Game; onClose: () => void }) {
  const toast = useToast();
  const fromGithub = game.userAdded?.source === "github";
  const [title, setTitle] = useState(game.title);
  const [desc, setDesc] = useState(game.shortDescription);
  const [developer, setDeveloper] = useState(game.developer);
  const [genre, setGenre] = useState(game.genres[0]?.name ?? "");
  const [saving, setSaving] = useState(false);
  const genres = useMemo(() => facets().genres.map((g) => g.ref.name), []);
  return (
    <Dialog open onClose={onClose} title={`Edit ${game.title}`}>
      <form
        className="space-y-3"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!title.trim()) return;
          setSaving(true);
          try {
            await updateUserGame(game.userAdded!.id, {
              title: title.trim().slice(0, 80),
              shortDescription: desc.trim().slice(0, 300),
              ...(fromGithub ? {} : { developer: developer.trim().slice(0, 80) || "Unknown developer" }),
              genres: genre.trim() ? [{ name: genre.trim(), slug: slugify(genre.trim()) }] : [],
            });
            toast("Details saved");
            onClose();
          } catch (err) {
            toast((err as Error).message, "error");
            setSaving(false);
          }
        }}
      >
        <div>
          <label htmlFor="edit-title" className="gd-label">Title</label>
          <input id="edit-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} required className="gd-input" />
        </div>
        <div>
          <label htmlFor="edit-desc" className="gd-label">Short description</label>
          <textarea id="edit-desc" value={desc} onChange={(e) => setDesc(e.target.value)} maxLength={300} rows={3} className="gd-input" />
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="edit-dev" className="gd-label">Developer</label>
            <input id="edit-dev" value={developer} onChange={(e) => setDeveloper(e.target.value)} maxLength={80} className="gd-input" readOnly={fromGithub} />
          </div>
          <div>
            <label htmlFor="edit-genre" className="gd-label">Genre</label>
            <input id="edit-genre" value={genre} onChange={(e) => setGenre(e.target.value)} list="edit-genres" maxLength={40} className="gd-input" />
            <datalist id="edit-genres">
              {genres.map((g) => (
                <option key={g} value={g} />
              ))}
            </datalist>
          </div>
        </div>
        {game.screenshots.length > 0 && (
          <div>
            <p className="gd-label">Screenshots</p>
            <div className="grid grid-cols-3 gap-2">
              {game.screenshots.map((s, i) => (
                <div key={s.id} className="relative">
                  <img src={imageUrl(s.id) ?? ""} alt={s.caption || `Screenshot ${i + 1}`} className={cn("aspect-video w-full bg-black object-cover", game.platform !== "web" && "gd-pixel")} />
                  {i === 0 && <span className="absolute left-1 top-1 rounded-[2px] bg-black/70 px-1 text-[10px] text-white">Cover</span>}
                  <button
                    type="button"
                    className="absolute right-1 top-1 rounded-[2px] bg-black/70 p-1 text-white hover:bg-[#7d2a14]"
                    aria-label={`Remove screenshot ${i + 1}`}
                    onClick={async () => {
                      await removeUserScreenshot(game.userAdded!.id, s.id);
                      toast("Screenshot removed");
                      onClose();
                    }}
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
        <p className="text-[12px] text-gd-dim">To change the cover, play the game, take a screenshot with the camera button and choose Use as cover.</p>
        <div className="flex justify-end gap-2">
          <button type="button" className="gd-btn gd-btn-dark" onClick={onClose}>Cancel</button>
          <button className="gd-btn gd-btn-green" disabled={saving || !title.trim()}>Save</button>
        </div>
      </form>
    </Dialog>
  );
}
