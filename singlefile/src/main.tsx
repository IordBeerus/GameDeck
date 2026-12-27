import { useEffect } from "react";
import { createRoot } from "react-dom/client";
import { Footer, StoreNav, TopNav } from "./components/nav";
import { useCatalogVersion } from "./data";
import { AboutPage } from "./pages/about";
import { AddGamePage } from "./pages/add";
import { BrowsePage } from "./pages/browse";
import { GamePage } from "./pages/game";
import { LibraryPage } from "./pages/library";
import { PlayPage } from "./pages/play";
import { ProfilePage } from "./pages/profile";
import { QueuePage } from "./pages/queue";
import { SettingsPage } from "./pages/settings";
import { StorePage } from "./pages/store";
import { WishlistPage } from "./pages/wishlist";
import { storageAvailable, useStore } from "./store";
import { EmptyState, Link, Notice, Page, ToastProvider, useRoute } from "./ui";
import { loadUserGames } from "./usergames";

declare global {
  const __BUILD_INFO__: { builtAt: string; games: number };
}

function useApplySettings() {
  const s = useStore((st) => st.settings);
  useEffect(() => {
    const d = document.documentElement;
    d.dataset.theme = s.theme;
    d.dataset.density = s.density;
    d.dataset.motion = s.motion;
    d.dataset.underline = String(s.underline);
    d.style.setProperty("--gd-font-scale", String(s.fontScale));
  }, [s]);
}

function Routes() {
  const { path, params } = useRoute();
  const parts = path.split("/").filter(Boolean);
  useEffect(() => {
    if (!path.startsWith("/play/")) window.scrollTo(0, 0);
  }, [path]);
  const withStoreNav = (node: React.ReactNode) => (
    <>
      <StoreNav />
      {node}
    </>
  );
  switch (parts[0]) {
    case undefined:
      return withStoreNav(<StorePage />);
    case "browse":
      return withStoreNav(<BrowsePage params={params} />);
    case "queue":
      return withStoreNav(<QueuePage />);
    case "game":
      return withStoreNav(<GamePage slug={decodeURIComponent(parts[1] ?? "")} />);
    case "play":
      return <PlayPage slug={decodeURIComponent(parts[1] ?? "")} />;
    case "library":
      return <LibraryPage params={params} />;
    case "wishlist":
      return withStoreNav(<WishlistPage />);
    case "profile":
      return <ProfilePage params={params} />;
    case "settings":
      return <SettingsPage />;
    case "about":
      return <AboutPage params={params} />;
    case "add":
      return <AddGamePage params={params} />;
    default:
      return (
        <Page className="py-16">
          <EmptyState title="This page doesn't exist" action={<Link to="/" className="gd-btn gd-btn-blue">Go to the store</Link>}>
            The link may be from another version of GameDeck.
          </EmptyState>
        </Page>
      );
  }
}

function App() {
  useApplySettings();
  const { path } = useRoute();
  // Pages read the catalog when they render; remount them when added games change.
  const catalogVersion = useCatalogVersion();
  return (
    <ToastProvider>
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-[200] focus:bg-white focus:px-3 focus:py-2 focus:text-black" onClick={(e) => {
        e.preventDefault();
        document.getElementById("main")?.focus();
      }}>
        Skip to content
      </a>
      <TopNav />
      {!storageAvailable && !path.startsWith("/play/") && (
        <div className="mx-auto mt-3 max-w-[1100px] px-3 sm:px-4">
          <Notice tone="warn">This browser isn't letting GameDeck save anything (private browsing or blocked storage). Your library, play time and game saves will be lost when you close this tab. Export them from Settings to keep them.</Notice>
        </div>
      )}
      <main id="main" tabIndex={-1} className="outline-none" key={path.startsWith("/play/") ? "player" : catalogVersion}>
        <Routes />
      </main>
      <Footer />
    </ToastProvider>
  );
}

// Added games live in IndexedDB; load them first so links to them work on the first render.
const ready = Promise.race([loadUserGames().catch(() => {}), new Promise((r) => setTimeout(r, 2500))]);
ready.then(() => createRoot(document.getElementById("root")!).render(<App />));
