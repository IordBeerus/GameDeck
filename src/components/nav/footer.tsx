import Link from "next/link";
import { LogoMark } from "./logo";

export function Footer() {
  return (
    <footer className="mt-16 border-t border-white/5 bg-gd-header py-8 text-xs text-gd-dim">
      <div className="mx-auto flex max-w-[1240px] flex-col gap-4 px-5 md:flex-row md:items-start md:justify-between">
        <div className="flex max-w-xl gap-3">
          <LogoMark className="h-8 w-8 shrink-0 opacity-70" />
          <p className="leading-relaxed">
            GameDeck is an independent catalog of open-source HTML5 and retro homebrew games discovered on GitHub. It is not affiliated with, endorsed by,
            or connected to Valve Corporation or Steam. Every game remains the work of its developers and is hosted under its own license; store text and
            artwork come from each project&apos;s repository with attribution.
          </p>
        </div>
        <nav aria-label="Footer" className="flex flex-wrap gap-x-5 gap-y-2 text-gd-muted">
          <Link href="/about" className="hover:text-white">About</Link>
          <Link href="/about#licenses" className="hover:text-white">Licenses &amp; attribution</Link>
          <Link href="/about#privacy" className="hover:text-white">Privacy</Link>
          <Link href="/store/browse" className="hover:text-white">All games</Link>
          <Link href="/community" className="hover:text-white">Community</Link>
          <Link href="/submit" className="hover:text-white">Submit a game</Link>
        </nav>
      </div>
    </footer>
  );
}
