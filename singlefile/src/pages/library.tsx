import { Clock, Eye, EyeOff, Folder, FolderPlus, Heart, Pencil, Search, Star, Trash, Plus } from "lucide-react";
import { useMemo, useState } from "react";
import { PlayButton } from "../components/cards";
import { BY_SLUG, imageUrl, PLATFORM_LABEL, type Game } from "../data";
import { actions, deleteSave, hasSave, saveSize, useStore, type LibraryEntry } from "../store";
import { bytes, cn, Dialog, EmptyState, formatDate, formatDuration, GameArt, Link, navigate, PlatformBadge, plural, timeAgo, useConfirm, useToast } from "../ui";

type Row = { game: Game; entry: LibraryEntry };

export function LibraryPage({ params }: { params: URLSearchParams }) {
  const library = useStore((s) => s.library);
  const collections = useStore((s) => s.collections);
  const filter = params.get("filter") ?? "all";
  const collection = params.get("collection");
  const selected = params.get("game");
  const view = params.get("view");
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<"recent" | "title" | "playtime">("recent");

  const rows: Row[] = useMemo(
    () =>
      Object.entries(library)
        .map(([slug, entry]) => ({ game: BY_SLUG.get(slug)!, entry }))
        .filter((r) => r.game),
    [library],
  );
  const visible = rows
    .filter((r) => (filter === "hidden" ? r.entry.hidden : !r.entry.hidden))
    .filter((r) => (filter === "favorites" ? r.entry.favorite : true))
    .filter((r) => (collection ? r.entry.collections.includes(collection) : true))
    .filter((r) => !q || r.game.title.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) =>
      sort === "title" ? a.game.title.localeCompare(b.game.title) : sort === "playtime" ? b.entry.playSeconds - a.entry.playSeconds : (b.entry.lastPlayedAt ?? b.entry.addedAt).localeCompare(a.entry.lastPlayedAt ?? a.entry.addedAt),
    );
  const set = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    const s = next.toString();
    navigate(`/library${s ? `?${s}` : ""}`, true);
  };
  const sel = selected ? rows.find((r) => r.game.slug === selected) : null;

  return (
    <div className="min-h-[calc(100vh-88px)]" style={{ background: "var(--gd-library-bg)" }}>
      <div className="mx-auto grid max-w-[1400px] grid-cols-1 md:grid-cols-[260px_minmax(0,1fr)]">
        <aside className="border-r border-black/30 bg-[#171d25]/80 p-3 md:min-h-[calc(100vh-88px)]" aria-label="Your games">
          <div className="mb-2 flex items-center gap-2">
            <Link to="/library" className="font-[family-name:var(--font-display)] text-[14px] uppercase tracking-wider text-white hover:text-gd-link">Home</Link>
            <span className="ml-auto text-[12px] text-gd-dim">{plural(rows.filter((r) => !r.entry.hidden).length, "game")}</span>
          </div>
          <div className="relative mb-2">
            <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-gd-dim" aria-hidden />
            <label htmlFor="lib-q" className="sr-only">Search your library</label>
            <input id="lib-q" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name" className="gd-input h-[30px] py-0 pl-7 text-[13px]" />
          </div>
          <div className="mb-2 flex gap-1 text-[12px]" role="group" aria-label="Filter">
            {[
              ["all", "All"],
              ["favorites", "Favorites"],
              ["hidden", "Hidden"],
            ].map(([k, label]) => (
              <button key={k} onClick={() => set({ filter: k === "all" ? null : k, collection: null })} className={cn("rounded-[2px] px-2 py-1", filter === k && !collection ? "bg-gd-tagbg text-white" : "text-gd-muted hover:text-white")} aria-pressed={filter === k && !collection}>
                {label}
              </button>
            ))}
            <select value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} className="ml-auto rounded-[2px] bg-black/30 px-1 text-[12px] text-gd-text" aria-label="Sort">
              <option value="recent">Recent</option>
              <option value="title">A–Z</option>
              <option value="playtime">Play time</option>
            </select>
          </div>
          {collections.length > 0 && (
            <div className="mb-2">
              <p className="mb-1 text-[11px] uppercase tracking-wider text-gd-dim">Collections</p>
              {collections.map((c) => (
                <button key={c.id} onClick={() => set({ collection: collection === c.id ? null : c.id, filter: null })} className={cn("flex w-full items-center gap-2 rounded-[2px] px-2 py-1 text-left text-[13px]", collection === c.id ? "bg-gd-tagbg text-white" : "text-gd-text hover:bg-white/5")}>
                  <Folder className="h-3.5 w-3.5" aria-hidden /> <span className="truncate">{c.name}</span>
                  <span className="ml-auto text-[11px] text-gd-dim">{rows.filter((r) => r.entry.collections.includes(c.id)).length}</span>
                </button>
              ))}
            </div>
          )}
          <ul className="space-y-0.5">
            {visible.map(({ game, entry }) => (
              <li key={game.slug}>
                <button onClick={() => set({ game: game.slug })} className={cn("flex w-full items-center gap-2 rounded-[2px] px-1.5 py-1 text-left text-[13px]", selected === game.slug ? "bg-[#3d4450] text-white" : "text-gd-text hover:bg-white/5")} aria-current={selected === game.slug}>
                  <span className="h-[22px] w-[38px] shrink-0 overflow-hidden"><GameArt game={game} size="sm" /></span>
                  <span className="truncate">{game.title}</span>
                  {entry.favorite && <Star className="ml-auto h-3 w-3 shrink-0 fill-[#e5c26a] text-[#e5c26a]" aria-label="Favorite" />}
                </button>
              </li>
            ))}
          </ul>
          {rows.length > 0 && visible.length === 0 && <p className="px-2 py-3 text-[12px] text-gd-muted">No games here.</p>}
          <Link to="/add" className="mt-3 flex items-center justify-center gap-1.5 rounded-[2px] border border-dashed border-white/15 px-2 py-2 text-[13px] text-gd-muted hover:border-gd-link hover:text-white">
            <Plus className="h-3.5 w-3.5" aria-hidden /> Add a game
          </Link>
        </aside>

        <section className="min-w-0 p-3 md:p-6">
          {rows.length === 0 ? (
            <EmptyState
              title="Your library is empty"
              action={
                <span className="flex flex-wrap justify-center gap-2">
                  <Link to="/" className="gd-btn gd-btn-blue">Go to the store</Link>
                  <Link to="/add" className="gd-btn gd-btn-dark">Add your own game</Link>
                </span>
              }
            >
              Games you play are added automatically. You can also add them from a game's page, or add games from your computer or GitHub.
            </EmptyState>
          ) : sel ? (
            <GamePanel row={sel} collections={collections} />
          ) : view === "collections" ? (
            <CollectionsView rows={rows} />
          ) : (
            <LibraryHome rows={rows.filter((r) => !r.entry.hidden)} />
          )}
        </section>
      </div>
    </div>
  );
}

function LibraryHome({ rows }: { rows: Row[] }) {
  const recent = [...rows].filter((r) => r.entry.lastPlayedAt).sort((a, b) => (b.entry.lastPlayedAt ?? "").localeCompare(a.entry.lastPlayedAt ?? "")).slice(0, 6);
  const total = rows.reduce((n, r) => n + r.entry.playSeconds, 0);
  const all = [...rows].sort((a, b) => a.game.title.localeCompare(b.game.title));
  return (
    <div className="space-y-8">
      <div className="flex flex-wrap gap-6 text-[13px] text-gd-muted">
        <span><b className="text-[20px] font-normal text-white">{rows.length}</b> games</span>
        <span><b className="text-[20px] font-normal text-white">{formatDuration(total)}</b> played in this browser</span>
      </div>
      {recent.length > 0 && (
        <div>
          <h2 className="gd-section-title mb-3">Recent games</h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {recent.map(({ game, entry }) => (
              <Link key={game.slug} to={`/library?game=${game.slug}`} className="gd-card-hover block bg-black/30">
                <div className="aspect-[3/4] overflow-hidden"><GameArt game={game} src={imageUrl(game.screenshots[0]?.id)} /></div>
                <p className="truncate px-2 pt-1.5 text-[13px] text-white">{game.title}</p>
                <p className="px-2 pb-2 text-[11px] text-gd-muted">{timeAgo(entry.lastPlayedAt)}</p>
              </Link>
            ))}
          </div>
        </div>
      )}
      <div>
        <h2 className="gd-section-title mb-3">All games ({all.length})</h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {all.map(({ game, entry }) => (
            <div key={game.slug} className="flex items-center gap-3 bg-black/25 p-2">
              <Link to={`/library?game=${game.slug}`} className="h-[54px] w-[116px] shrink-0 overflow-hidden"><GameArt game={game} size="sm" /></Link>
              <div className="min-w-0 flex-1">
                <Link to={`/library?game=${game.slug}`} className="block truncate text-[14px] text-white hover:text-gd-link">{game.title}</Link>
                <p className="text-[11px] text-gd-muted">{entry.playSeconds ? formatDuration(entry.playSeconds) : "Not played yet"}</p>
              </div>
              <PlayButton game={game} />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function GamePanel({ row, collections }: { row: Row; collections: { id: string; name: string }[] }) {
  const { game, entry } = row;
  const [confirm, confirmNode] = useConfirm();
  const toast = useToast();
  const [newName, setNewName] = useState("");
  const [saveExists, setSaveExists] = useState(() => hasSave(game.slug));
  const hero = imageUrl(game.screenshots[0]?.id);
  return (
    <div>
      <div className="relative -mx-3 -mt-3 mb-5 h-[220px] overflow-hidden md:-mx-6 md:-mt-6 md:h-[300px]">
        {hero ? (
          game.platform !== "web" ? (
            <div className="relative h-full w-full bg-black">
              <img src={hero} alt="" className="absolute inset-0 h-full w-full scale-110 object-cover opacity-40 blur-xl" />
              <img src={hero} alt="" className="gd-pixel relative mx-auto h-full object-contain opacity-80" />
            </div>
          ) : (
            <img src={hero} alt="" className="h-full w-full object-cover opacity-70" />
          )
        ) : (
          <GameArt game={game} src={null} size="lg" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-[#1d2027] via-transparent to-transparent" />
        <h1 className="absolute bottom-4 left-4 font-[family-name:var(--font-display)] text-[32px] font-bold text-white drop-shadow-lg md:bottom-6 md:left-6 md:text-[44px]">{game.title}</h1>
      </div>
      <div className="mb-5 flex flex-wrap items-center gap-4 bg-black/30 p-3">
        <PlayButton game={game} size="lg" />
        <div className="text-[12px] text-gd-muted">
          <p className="uppercase tracking-wider text-gd-dim">Last played</p>
          <p className="text-[14px] text-white">{entry.lastPlayedAt ? timeAgo(entry.lastPlayedAt) : "Never"}</p>
        </div>
        <div className="text-[12px] text-gd-muted">
          <p className="uppercase tracking-wider text-gd-dim">Play time</p>
          <p className="text-[14px] text-white">{formatDuration(entry.playSeconds)}</p>
        </div>
        <div className="text-[12px] text-gd-muted">
          <p className="uppercase tracking-wider text-gd-dim">Sessions</p>
          <p className="text-[14px] text-white">{entry.sessions}</p>
        </div>
        <div className="ml-auto flex flex-wrap gap-1.5">
          <button className={cn("gd-btn", entry.favorite ? "gd-btn-soft" : "gd-btn-dark")} aria-pressed={entry.favorite} onClick={() => actions.setLibraryFlag(game.slug, "favorite", !entry.favorite)}>
            <Heart className={cn("h-4 w-4", entry.favorite && "fill-current")} /> {entry.favorite ? "Favorite" : "Add to favorites"}
          </button>
          <button className="gd-btn gd-btn-dark" aria-pressed={entry.hidden} onClick={() => { actions.setLibraryFlag(game.slug, "hidden", !entry.hidden); toast(entry.hidden ? `${game.title} is visible again` : `${game.title} is hidden (see the Hidden filter)`); }}>
            {entry.hidden ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />} {entry.hidden ? "Unhide" : "Hide"}
          </button>
          <Link to={`/game/${game.slug}`} className="gd-btn gd-btn-dark">Store page</Link>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className="bg-black/25 p-4">
          <h2 className="gd-section-title mb-2">About</h2>
          <p className="text-[13px] text-gd-text">{game.shortDescription}</p>
          <p className="mt-2 flex items-center gap-2 text-[12px] text-gd-muted"><PlatformBadge platform={game.platform} /> {PLATFORM_LABEL[game.platform]} · {game.developer}</p>
          <p className="mt-1 text-[12px] text-gd-dim">Added to your library {formatDate(entry.addedAt)}</p>
        </div>
        <div className="bg-black/25 p-4">
          <h2 className="gd-section-title mb-2">Collections</h2>
          {collections.length === 0 && <p className="mb-2 text-[13px] text-gd-muted">Group games however you like, for example “Couch co-op” or “Short breaks”.</p>}
          <div className="mb-3 flex flex-wrap gap-1.5">
            {collections.map((c) => {
              const on = entry.collections.includes(c.id);
              return (
                <button key={c.id} onClick={() => actions.toggleCollection(game.slug, c.id)} className={cn("gd-btn min-h-[28px] text-[12px]", on ? "gd-btn-soft" : "gd-btn-dark")} aria-pressed={on}>
                  <Folder className="h-3.5 w-3.5" /> {c.name}
                </button>
              );
            })}
          </div>
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (!newName.trim()) return;
              const id = actions.createCollection(newName);
              actions.toggleCollection(game.slug, id);
              setNewName("");
              toast(`Added ${game.title} to “${newName.trim()}”`);
            }}
          >
            <label htmlFor="new-col" className="sr-only">New collection name</label>
            <input id="new-col" value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="New collection" maxLength={40} className="gd-input h-[30px] py-0 text-[13px]" />
            <button className="gd-btn gd-btn-dark min-h-[30px]" disabled={!newName.trim()}><FolderPlus className="h-4 w-4" /> Add</button>
          </form>
        </div>
        <div className="bg-black/25 p-4">
          <h2 className="gd-section-title mb-2">Saved game data</h2>
          {saveExists ? (
            <>
              <p className="text-[13px] text-gd-text">This game has saved progress or settings in this browser ({bytes(saveSize(game.slug) * 2)}).</p>
              <button
                className="gd-btn gd-btn-danger mt-3 min-h-[28px] text-[12px]"
                onClick={async () => {
                  if (await confirm(`Delete ${game.title}'s saved data?`, "The game's saved progress, high scores and settings in this browser will be deleted. This can't be undone.", "Delete saved data", true)) {
                    deleteSave(game.slug);
                    setSaveExists(false);
                    toast("Saved data deleted");
                  }
                }}
              >
                <Trash className="h-3.5 w-3.5" /> Delete saved data
              </button>
            </>
          ) : (
            <p className="text-[13px] text-gd-muted">No saved data yet. Games that save progress or high scores keep them in this browser.</p>
          )}
          {game.kind === "retro" && <p className="mt-2 text-[12px] text-gd-dim">NES and Game Boy games keep in-game saves only until you close the game.</p>}
        </div>
        <div className="bg-black/25 p-4">
          <h2 className="gd-section-title mb-2">Manage</h2>
          <p className="text-[13px] text-gd-muted">Removing a game also removes its play time from your stats. Its saved data stays unless you delete it.</p>
          <button
            className="gd-btn gd-btn-dark mt-3 min-h-[28px] text-[12px]"
            onClick={async () => {
              if (await confirm(`Remove ${game.title} from your library?`, "You can add it again any time from its store page.", "Remove")) {
                actions.removeFromLibrary(game.slug);
                navigate("/library", true);
                toast(`Removed ${game.title} from your library`);
              }
            }}
          >
            <Trash className="h-3.5 w-3.5" /> Remove from library
          </button>
        </div>
      </div>
      <SessionList slug={game.slug} />
      {confirmNode}
    </div>
  );
}

function SessionList({ slug }: { slug: string }) {
  const sessions = useStore((s) => s.sessions).filter((x) => x.slug === slug).slice(0, 8);
  if (!sessions.length) return null;
  return (
    <div className="mt-5 bg-black/25 p-4">
      <h2 className="gd-section-title mb-2">Recent sessions</h2>
      <ul className="space-y-1 text-[13px]">
        {sessions.map((s) => (
          <li key={s.startedAt} className="flex justify-between gap-3 border-b border-white/5 py-1">
            <span className="flex items-center gap-2 text-gd-text"><Clock className="h-3.5 w-3.5 text-gd-dim" /> {new Date(s.startedAt).toLocaleString()}</span>
            <span className="text-gd-muted">{formatDuration(s.seconds)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function CollectionsView({ rows }: { rows: Row[] }) {
  const collections = useStore((s) => s.collections);
  const [confirm, confirmNode] = useConfirm();
  const [editing, setEditing] = useState<{ id: string; name: string } | null>(null);
  const [name, setName] = useState("");
  const toast = useToast();
  return (
    <div>
      <h1 className="mb-4 font-[family-name:var(--font-display)] text-[22px] uppercase tracking-wide text-white">Collections</h1>
      <form
        className="mb-5 flex max-w-md gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!name.trim()) return;
          actions.createCollection(name);
          toast(`Created “${name.trim()}”`);
          setName("");
        }}
      >
        <label htmlFor="col-name" className="sr-only">Collection name</label>
        <input id="col-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="New collection name" maxLength={40} className="gd-input" />
        <button className="gd-btn gd-btn-blue" disabled={!name.trim()}><FolderPlus className="h-4 w-4" /> Create</button>
      </form>
      {collections.length === 0 ? (
        <EmptyState title="No collections yet">Create one here, then add games to it from each game in your library.</EmptyState>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {collections.map((c) => {
            const games = rows.filter((r) => r.entry.collections.includes(c.id));
            return (
              <div key={c.id} className="bg-black/25 p-3">
                <div className="mb-2 flex items-center gap-2">
                  <Folder className="h-4 w-4 text-gd-link" />
                  <Link to={`/library?collection=${c.id}`} className="truncate text-[15px] text-white hover:text-gd-link">{c.name}</Link>
                  <span className="ml-auto text-[12px] text-gd-dim">{plural(games.length, "game")}</span>
                </div>
                <div className="mb-2 grid grid-cols-4 gap-1">
                  {games.slice(0, 4).map((r) => (
                    <div key={r.game.slug} className="aspect-video overflow-hidden"><GameArt game={r.game} size="sm" /></div>
                  ))}
                </div>
                <div className="flex gap-1.5">
                  <button className="gd-btn gd-btn-dark min-h-[26px] text-[12px]" onClick={() => setEditing({ id: c.id, name: c.name })}><Pencil className="h-3.5 w-3.5" /> Rename</button>
                  <button
                    className="gd-btn gd-btn-dark min-h-[26px] text-[12px]"
                    onClick={async () => {
                      if (await confirm(`Delete “${c.name}”?`, "The games stay in your library; only the collection is deleted.", "Delete collection", true)) actions.deleteCollection(c.id);
                    }}
                  >
                    <Trash className="h-3.5 w-3.5" /> Delete
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
      <Dialog open={!!editing} onClose={() => setEditing(null)} title="Rename collection">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (editing) actions.renameCollection(editing.id, editing.name);
            setEditing(null);
          }}
        >
          <label htmlFor="rename" className="gd-label">Name</label>
          <input id="rename" value={editing?.name ?? ""} onChange={(e) => editing && setEditing({ ...editing, name: e.target.value })} maxLength={40} className="gd-input" />
          <div className="mt-4 flex justify-end gap-2">
            <button type="button" className="gd-btn gd-btn-dark" onClick={() => setEditing(null)}>Cancel</button>
            <button className="gd-btn gd-btn-blue">Save</button>
          </div>
        </form>
      </Dialog>
      {confirmNode}
    </div>
  );
}
