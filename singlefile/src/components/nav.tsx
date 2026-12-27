import { ChevronDown, Heart, Menu, Search, Settings as SettingsIcon, WifiOff, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { facets, GAMES, PLATFORM_LABEL } from "../data";
import { searchGames } from "../recommend";
import { actions, useStore } from "../store";
import { Avatar, cn, GameArt, Link, Logo, navigate, useRoute } from "../ui";

type Item = { label: string; to: string; match: (p: string) => boolean; children?: { label: string; to: string }[] };
const ITEMS: Item[] = [
  {
    label: "Store",
    to: "/",
    match: (p) => p === "/" || p.startsWith("/browse") || p.startsWith("/game") || p.startsWith("/queue") || p.startsWith("/add"),
    children: [
      { label: "Home", to: "/" },
      { label: "Browse all games", to: "/browse" },
      { label: "HTML5 games", to: "/browse?platform=html5" },
      { label: "Retro games", to: "/browse?platform=retro" },
      { label: "Discovery queue", to: "/queue" },
      { label: "Wishlist", to: "/wishlist" },
      { label: "Add a game", to: "/add" },
    ],
  },
  {
    label: "Library",
    to: "/library",
    match: (p) => p.startsWith("/library"),
    children: [
      { label: "Home", to: "/library" },
      { label: "Favorites", to: "/library?filter=favorites" },
      { label: "Collections", to: "/library?view=collections" },
      { label: "Games you added", to: "/browse?f=added" },
      { label: "Add a game", to: "/add" },
    ],
  },
  {
    label: "You",
    to: "/profile",
    match: (p) => p.startsWith("/profile") || p.startsWith("/wishlist"),
    children: [
      { label: "Profile", to: "/profile" },
      { label: "Your reviews", to: "/profile?section=reviews" },
      { label: "Wishlist", to: "/wishlist" },
      { label: "Settings", to: "/settings" },
    ],
  },
  { label: "About", to: "/about", match: (p) => p.startsWith("/about") },
];

export function TopNav() {
  const { path } = useRoute();
  const wishCount = useStore((s) => Object.keys(s.wishlist).length);
  const profile = useStore((s) => s.profile);
  const [open, setOpen] = useState<string | null>(null);
  const [drawer, setDrawer] = useState(false);
  const closeTimer = useRef<number | undefined>(undefined);
  useEffect(() => {
    setDrawer(false);
    setOpen(null);
  }, [path]);
  if (path.startsWith("/play/")) return null;
  return (
    <header className="sticky top-0 z-50 bg-gd-header shadow-[0_1px_0_rgba(0,0,0,.4)]">
      <div className="mx-auto flex h-[60px] max-w-[1100px] items-center gap-4 px-3 sm:px-4 lg:h-[88px]">
        <button className="rounded-[2px] p-1.5 text-gd-text hover:bg-white/10 lg:hidden" onClick={() => setDrawer(true)} aria-label="Open menu">
          <Menu className="h-6 w-6" />
        </button>
        <Link to="/" className="shrink-0" aria-label="GameDeck store home">
          <Logo />
        </Link>
        <nav className="ml-4 hidden h-full items-stretch gap-1 lg:flex" aria-label="Main">
          {ITEMS.map((item) => (
            <div
              key={item.label}
              className="relative flex items-center"
              onMouseEnter={() => {
                window.clearTimeout(closeTimer.current);
                setOpen(item.label);
              }}
              onMouseLeave={() => (closeTimer.current = window.setTimeout(() => setOpen(null), 150))}
            >
              <Link
                to={item.to}
                className={cn(
                  "flex h-full items-center gap-1 px-2.5 pt-1 font-[family-name:var(--font-display)] text-[15px] uppercase tracking-[0.06em] hover:text-white",
                  item.match(path) ? "border-b-[3px] border-gd-link text-gd-link" : "border-b-[3px] border-transparent text-gd-text",
                )}
                aria-current={item.match(path) ? "page" : undefined}
                aria-haspopup={item.children ? "menu" : undefined}
                aria-expanded={item.children ? open === item.label : undefined}
                onFocus={() => setOpen(item.label)}
              >
                {item.label}
                {item.children && <ChevronDown className="h-3.5 w-3.5 opacity-60" aria-hidden />}
              </Link>
              {item.children && open === item.label && (
                <div role="menu" className="absolute left-0 top-full z-50 min-w-[200px] bg-[#3d4450] py-1.5 shadow-xl" onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setOpen(null)}>
                  {item.children.map((c) => (
                    <Link key={c.to} to={c.to} role="menuitem" className="block px-4 py-1.5 text-[13px] text-[#dcdedf] hover:bg-[#dcdedf] hover:text-[#171a21]">
                      {c.label}
                    </Link>
                  ))}
                </div>
              )}
            </div>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-1.5">
          <Link to="/about" className="hidden items-center gap-1.5 rounded-[2px] bg-[#2a3f5a] px-2 py-1 text-[11px] uppercase tracking-wider text-[#bfe6ff] hover:text-white sm:flex" title="This is the offline edition of GameDeck. What's included?">
            <WifiOff className="h-3.5 w-3.5" aria-hidden /> Offline edition
          </Link>
          <Link to="/wishlist" className="relative rounded-[2px] p-2 text-gd-text hover:bg-white/10 hover:text-white" aria-label={`Wishlist, ${wishCount} games`}>
            <Heart className="h-5 w-5" />
            {wishCount > 0 && <span className="absolute -right-0.5 -top-0.5 min-w-[17px] rounded-full bg-gd-accent px-1 text-center text-[10px] font-bold leading-[17px] text-white">{wishCount}</span>}
          </Link>
          <Link to="/settings" className="rounded-[2px] p-2 text-gd-text hover:bg-white/10 hover:text-white" aria-label="Settings">
            <SettingsIcon className="h-5 w-5" />
          </Link>
          <Link to="/profile" className="ml-1 flex items-center gap-2 rounded-[2px] p-1 hover:bg-white/10" aria-label={`Your profile: ${profile.name}`}>
            <Avatar name={profile.name} color={profile.color} size={30} />
            <span className="hidden max-w-[120px] truncate text-[13px] text-gd-text md:inline">{profile.name}</span>
          </Link>
        </div>
      </div>
      {drawer && (
        <div className="fixed inset-0 z-[60] bg-black/60 lg:hidden" onClick={() => setDrawer(false)}>
          <nav className="h-full w-[280px] overflow-auto bg-gd-header p-3" onClick={(e) => e.stopPropagation()} aria-label="Main">
            <div className="mb-3 flex items-center justify-between">
              <Logo />
              <button className="rounded-[2px] p-1.5 text-gd-text hover:bg-white/10" onClick={() => setDrawer(false)} aria-label="Close menu">
                <X className="h-5 w-5" />
              </button>
            </div>
            {ITEMS.map((item) => (
              <div key={item.label} className="mb-2">
                <Link to={item.to} className={cn("block px-2 py-2 font-[family-name:var(--font-display)] uppercase tracking-wider", item.match(path) ? "text-gd-link" : "text-white")}>
                  {item.label}
                </Link>
                {item.children?.map((c) => (
                  <Link key={c.to} to={c.to} className="block px-4 py-1.5 text-[14px] text-gd-muted hover:text-white">
                    {c.label}
                  </Link>
                ))}
              </div>
            ))}
            <Link to="/about" className="mt-4 flex items-center gap-2 px-2 text-[13px] text-[#bfe6ff]">
              <WifiOff className="h-4 w-4" /> Offline edition: what's included
            </Link>
          </nav>
        </div>
      )}
    </header>
  );
}

/** The blue store sub-bar with category menus and search. */
export function StoreNav() {
  const { genres, tags } = useMemo(facets, []);
  const [open, setOpen] = useState<string | null>(null);
  return (
    <div className="relative z-40 mx-auto mb-4 mt-4 max-w-[1100px] px-3 sm:px-4">
      <div className="flex h-[35px] items-stretch rounded-[2px] shadow-[0_0_3px_rgba(0,0,0,.4)]" style={{ background: "var(--gd-store-nav)" }}>
        <div className="hidden items-stretch md:flex">
          <Link to="/browse" className="flex items-center px-3 text-[13px] text-[#e5e5e5] hover:bg-white/15 hover:text-white">Browse</Link>
          {[
            { key: "genres", label: "Genres", list: genres.map((g) => ({ label: g.ref.name, to: `/browse?genre=${g.ref.slug}`, count: g.count })) },
            { key: "tags", label: "Tags", list: tags.slice(0, 24).map((g) => ({ label: g.ref.name, to: `/browse?tag=${g.ref.slug}`, count: g.count })) },
            {
              key: "platforms",
              label: "Platforms",
              list: [
                { label: "HTML5 (browser)", to: "/browse?platform=html5", count: GAMES.filter((g) => g.platform === "web").length },
                { label: "All retro", to: "/browse?platform=retro", count: GAMES.filter((g) => g.platform !== "web").length },
                ...(["nes", "gb", "gbc"] as const).map((p) => ({ label: PLATFORM_LABEL[p], to: `/browse?platform=${p}`, count: GAMES.filter((g) => g.platform === p).length })).filter((x) => x.count > 0),
              ],
            },
          ].map((menu) => (
            <div key={menu.key} className="relative flex" onMouseEnter={() => setOpen(menu.key)} onMouseLeave={() => setOpen(null)}>
              <button className="flex items-center gap-1 px-3 text-[13px] text-[#e5e5e5] hover:bg-white/15 hover:text-white" aria-haspopup="menu" aria-expanded={open === menu.key} onClick={() => setOpen(open === menu.key ? null : menu.key)}>
                {menu.label} <ChevronDown className="h-3 w-3" aria-hidden />
              </button>
              {open === menu.key && (
                <div role="menu" className="absolute left-0 top-full grid max-h-[60vh] w-[440px] grid-cols-2 gap-x-2 overflow-auto bg-[#1a2738] p-3 shadow-xl">
                  {menu.list.map((x) => (
                    <Link key={x.to} to={x.to} role="menuitem" className="flex items-center justify-between rounded-[2px] px-2 py-1 text-[13px] text-gd-text hover:bg-white/10 hover:text-white" onClick={() => setOpen(null)}>
                      <span>{x.label}</span>
                      <span className="text-[11px] text-gd-dim">{x.count}</span>
                    </Link>
                  ))}
                </div>
              )}
            </div>
          ))}
          <Link to="/queue" className="flex items-center px-3 text-[13px] text-[#e5e5e5] hover:bg-white/15 hover:text-white">Discovery queue</Link>
          <Link to="/add" className="flex items-center px-3 text-[13px] text-[#e5e5e5] hover:bg-white/15 hover:text-white">Add a game</Link>
        </div>
        <SearchBox />
      </div>
    </div>
  );
}

export function SearchBox() {
  const [q, setQ] = useState("");
  const [focus, setFocus] = useState(false);
  const [active, setActive] = useState(-1);
  const recent = useStore((s) => s.recentSearches);
  const { genres, tags } = useMemo(facets, []);
  const term = q.trim().toLowerCase();
  const results = useMemo(() => (term ? searchGames(term).slice(0, 5) : []), [term]);
  const refs = useMemo(
    () => (term ? [...genres.map((g) => ({ ...g.ref, kind: "genre" })), ...tags.map((g) => ({ ...g.ref, kind: "tag" }))].filter((r) => r.name.toLowerCase().includes(term)).slice(0, 4) : []),
    [term, genres, tags],
  );
  const options = [
    ...results.map((g) => ({ key: g.slug, to: `/game/${g.slug}`, node: <SuggestGame slug={g.slug} /> })),
    ...refs.map((r) => ({ key: `${r.kind}-${r.slug}`, to: `/browse?${r.kind}=${r.slug}`, node: <span className="text-[13px] text-gd-text">{r.kind === "genre" ? "Genre" : "Tag"}: <b className="text-white">{r.name}</b></span> })),
  ];
  const go = (to: string) => {
    actions.searched(q);
    setQ("");
    setFocus(false);
    (document.activeElement as HTMLElement | null)?.blur();
    navigate(to);
  };
  const submit = () => {
    if (active >= 0 && options[active]) return go(options[active].to);
    if (term) go(`/browse?q=${encodeURIComponent(q.trim())}`);
  };
  return (
    <div className="relative ml-auto flex items-center p-[3px]" onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setFocus(false)}>
      <label htmlFor="gd-search" className="sr-only">Search the store</label>
      <input
        id="gd-search"
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setActive(-1);
        }}
        onFocus={() => setFocus(true)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setActive((a) => Math.min(options.length - 1, a + 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((a) => Math.max(-1, a - 1));
          } else if (e.key === "Enter") {
            e.preventDefault();
            submit();
          } else if (e.key === "Escape") setFocus(false);
        }}
        placeholder="search"
        role="combobox"
        aria-expanded={focus && (options.length > 0 || (!term && recent.length > 0))}
        aria-controls="gd-search-list"
        aria-activedescendant={active >= 0 ? `gd-opt-${active}` : undefined}
        autoComplete="off"
        className="h-[29px] w-[160px] rounded-[3px] border border-black/40 bg-[#316282] px-2.5 text-[13px] text-white placeholder:italic placeholder:text-[#0e1c25] focus:bg-[#3b78a1] focus:outline-none sm:w-[220px]"
      />
      <button onClick={submit} className="ml-[3px] flex h-[29px] w-[29px] items-center justify-center rounded-[3px] bg-[#67c1f5]/25 text-[#67c1f5] hover:bg-[#67c1f5] hover:text-white" aria-label="Search">
        <Search className="h-4 w-4" />
      </button>
      {focus && (options.length > 0 || (!term && recent.length > 0) || term) && (
        <div id="gd-search-list" role="listbox" className="absolute right-0 top-full z-50 mt-1 w-[320px] bg-[#3d4450] py-1 shadow-xl">
          {!term &&
            recent.map((r) => (
              <button key={r} className="block w-full px-3 py-1.5 text-left text-[13px] text-[#dcdedf] hover:bg-white/10" onMouseDown={(e) => e.preventDefault()} onClick={() => go(`/browse?q=${encodeURIComponent(r)}`)}>
                {r}
              </button>
            ))}
          {!term && recent.length > 0 && (
            <button className="block w-full px-3 py-1 text-left text-[11px] text-gd-dim hover:text-white" onMouseDown={(e) => e.preventDefault()} onClick={() => actions.clearSearches()}>
              Clear recent searches
            </button>
          )}
          {options.map((o, i) => (
            <a
              key={o.key}
              id={`gd-opt-${i}`}
              role="option"
              aria-selected={i === active}
              href={`#${o.to}`}
              onMouseDown={(e) => e.preventDefault()}
              onClick={(e) => {
                e.preventDefault();
                go(o.to);
              }}
              className={cn("block px-3 py-1.5", i === active ? "bg-white/15" : "hover:bg-white/10")}
            >
              {o.node}
            </a>
          ))}
          {term && options.length === 0 && <p className="px-3 py-2 text-[13px] text-gd-muted">No games match “{q.trim()}”.</p>}
        </div>
      )}
    </div>
  );
}

function SuggestGame({ slug }: { slug: string }) {
  const g = GAMES.find((x) => x.slug === slug)!;
  return (
    <span className="flex items-center gap-2.5">
      <span className="h-[34px] w-[64px] shrink-0 overflow-hidden">
        <GameArt game={g} size="sm" />
      </span>
      <span className="min-w-0">
        <span className="block truncate text-[13px] text-white">{g.title}</span>
        <span className="block truncate text-[11px] text-gd-muted">{PLATFORM_LABEL[g.platform]} · {g.developer}</span>
      </span>
    </span>
  );
}

export function Footer() {
  const { path } = useRoute();
  if (path.startsWith("/play/")) return null;
  return (
    <footer className="mt-16 bg-gd-deep py-8 text-[12px] text-gd-dim">
      <div className="mx-auto max-w-[1100px] space-y-2 px-3 sm:px-4">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <Logo />
          <span>Offline edition</span>
        </div>
        <p>
          Every built-in game is open source and is shown with its license and a link to its source. Store text comes from each repository; screenshots were captured by GameDeck from the hosted builds or taken from the repository README. Games you add are saved in your browser and marked as added by you.
        </p>
        <p>GameDeck is an independent project. It is not affiliated with, endorsed or sponsored by Valve Corporation. Steam and Valve are trademarks of Valve Corporation.</p>
        <p className="flex flex-wrap gap-x-4">
          <Link to="/about" className="hover:text-white">About this file</Link>
          <Link to="/about?section=licenses" className="hover:text-white">Licenses</Link>
          <Link to="/add" className="hover:text-white">Add a game</Link>
          <Link to="/settings" className="hover:text-white">Settings</Link>
        </p>
      </div>
    </footer>
  );
}
