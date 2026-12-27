import { Check, Shield, WifiOff, X } from "lucide-react";
import { useEffect, useState } from "react";
import { BUILD, EMULATORS, GAMES, PLATFORM_LABEL, TRADEMARK } from "../data";
import { bytes, Dialog, formatDate, Link, LogoMark, Page } from "../ui";

export function AboutPage({ params }: { params: URLSearchParams }) {
  const section = params.get("section");
  const [notice, setNotice] = useState<(typeof EMULATORS)[number] | null>(null);
  useEffect(() => {
    if (section) window.setTimeout(() => document.getElementById(section)?.scrollIntoView({ behavior: "smooth" }), 50);
  }, [section]);
  const builtIn = GAMES.filter((g) => !g.userAdded);
  const playable = builtIn.filter((g) => g.playable);
  const totalBytes = playable.reduce((n, g) => n + (g.package?.rawBytes ?? 0), 0);
  return (
    <Page className="py-6">
      <div className="mb-6 flex items-center gap-4">
        <LogoMark className="h-14 w-14" />
        <div>
          <h1 className="text-[26px] font-normal text-white">GameDeck offline edition</h1>
          <p className="text-[13px] text-gd-muted">One file with {builtIn.length} open-source games, built {formatDate(BUILD.builtAt)}.</p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <section className="space-y-2 bg-black/25 p-4">
          <h2 className="gd-section-title flex items-center gap-2"><WifiOff className="h-4 w-4" /> How it works</h2>
          <p className="text-[13px] text-gd-text">
            Everything is inside this HTML file: the store, the {playable.length} playable games ({bytes(totalBytes)} unpacked) and the NES and Game Boy emulators. Open it in Chrome, Edge, Firefox or Safari. No installation, account or internet connection is needed. You can copy the file to another computer or a USB stick.
          </p>
          <p className="text-[13px] text-gd-text">
            Your library, play time, wishlist, reviews and each game's saved progress stay in this browser. Settings has export and import to move them.
          </p>
          <p className="text-[13px] text-gd-text">
            You can <Link to="/add" className="gd-link">add your own games</Link>: HTML5 games and NES or Game Boy ROMs from your computer, or from a GitHub link. They're saved in this browser, not in the file, and play offline too.
          </p>
        </section>

        <section className="space-y-2 bg-black/25 p-4">
          <h2 className="gd-section-title flex items-center gap-2"><Shield className="h-4 w-4" /> Safety</h2>
          <p className="text-[13px] text-gd-text">
            Each game runs in its own sandboxed frame that can't read GameDeck's data or other games' data. Games can't connect to the internet from here: ads, analytics and other outside requests are blocked, and the player shows what was blocked. Links in games to other websites open in a new tab.
          </p>
          <p className="text-[13px] text-gd-text">
            GameDeck itself only goes online when you add a game from a GitHub link: it then reads the repository from api.github.com and downloads its files from raw.githubusercontent.com, once. Games added from your computer never leave this device.
          </p>
        </section>

        <section className="bg-black/25 p-4 lg:col-span-2">
          <h2 className="gd-section-title mb-3">What's included</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <ul className="space-y-1.5 text-[13px] text-gd-text">
              {["Store with featured games, shelves, genres, tags and search", "Game pages with screenshots, controls, license and source links", "Player with volume, full screen, controls, screenshots and an on-screen controller for retro games", "Library with play time, favorites, hidden games and collections", "Wishlist, discovery queue and recommendations based on what you play", "Private reviews, a local profile, themes and accessibility settings", "Adding your own games from your computer or a GitHub link, with license checks for GitHub games", "Export, import and delete of all your data"].map((x) => (
                <li key={x} className="flex gap-2"><Check className="mt-0.5 h-4 w-4 shrink-0 text-[#a4d007]" /> {x}</li>
              ))}
            </ul>
            <div>
              <p className="mb-1.5 text-[13px] text-gd-muted">These need a server, so they're only in the online GameDeck:</p>
              <ul className="space-y-1.5 text-[13px] text-gd-muted">
                {["Accounts and signing in on several devices", "Friends, presence and direct messages", "Shared reviews, discussions, screenshots and moderation", "Notifications", "Submitting games for everyone, automatic GitHub discovery and updates", "The admin console"].map((x) => (
                  <li key={x} className="flex gap-2"><X className="mt-0.5 h-4 w-4 shrink-0 text-gd-dim" /> {x}</li>
                ))}
              </ul>
              <p className="mt-2 text-[12px] text-gd-dim">The online GameDeck is the same project run as a web server; see its README.</p>
            </div>
          </div>
        </section>

        <section id="licenses" className="scroll-mt-24 bg-black/25 p-4 lg:col-span-2">
          <h2 className="gd-section-title mb-3">Games and licenses</h2>
          <p className="mb-3 text-[13px] text-gd-text">
            Every built-in game is open source and keeps its own license. Each game's page shows the full license text, attribution and a link to the exact source of the build in this file. The games' code is included as published; while a game runs, GameDeck only redirects its file requests to the copies inside this file. To fit everything into one file, some long music tracks were re-encoded to 96 kbps MP3 and duplicate copies of files in other formats were left out; each game's page lists what changed, and the originals are in its repository.
          </p>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-[13px]">
              <thead className="text-[11px] uppercase tracking-wider text-gd-dim">
                <tr>
                  <th className="py-1.5 pr-3 font-normal">Game</th>
                  <th className="py-1.5 pr-3 font-normal">Platform</th>
                  <th className="py-1.5 pr-3 font-normal">License</th>
                  <th className="py-1.5 pr-3 font-normal">Source</th>
                  <th className="py-1.5 font-normal">In this file</th>
                </tr>
              </thead>
              <tbody>
                {[...builtIn].sort((a, b) => a.title.localeCompare(b.title)).map((g) => (
                  <tr key={g.slug} className="border-t border-white/5">
                    <td className="py-1.5 pr-3"><Link to={`/game/${g.slug}`} className="gd-link">{g.title}</Link></td>
                    <td className="py-1.5 pr-3 text-gd-text">{PLATFORM_LABEL[g.platform]}</td>
                    <td className="py-1.5 pr-3 text-gd-text">{g.license.spdx ?? g.license.name ?? "—"}</td>
                    <td className="py-1.5 pr-3"><a href={g.repo.url} target="_blank" rel="noopener noreferrer" className="gd-link">{g.repo.fullName}</a></td>
                    <td className="py-1.5 text-gd-muted">{g.playable ? bytes(g.package?.rawBytes ?? 0) : "Listed only"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {EMULATORS.length > 0 && (
          <section className="bg-black/25 p-4">
            <h2 className="gd-section-title mb-3">Emulators</h2>
            <ul className="space-y-2 text-[13px]">
              {EMULATORS.map((e) => (
                <li key={e.name}>
                  <span className="text-white">{e.name} {e.version}</span> <span className="text-gd-muted">· {e.license}</span>
                  <div className="mt-0.5 flex gap-3 text-[12px]">
                    <a href={e.url} target="_blank" rel="noopener noreferrer" className="gd-link">Source code</a>
                    <button className="gd-link" onClick={() => setNotice(e)}>License text</button>
                  </div>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-[12px] text-gd-dim">Both are included unmodified as separate programs. WasmBoy is free software under the GNU GPL v3 or later; its complete source for this version is at the link above.</p>
          </section>
        )}

        <section className="bg-black/25 p-4">
          <h2 className="gd-section-title mb-3">Credits</h2>
          <p className="text-[13px] text-gd-text">Store text comes from each game's README. Screenshots were captured by GameDeck from the running games or taken from the repository README. GitHub figures (stars, forks, dates) are as recorded when this file was built.</p>
          <p className="mt-2 text-[12px] text-gd-dim">GameDeck is an independent project and isn't affiliated with, endorsed or sponsored by Valve Corporation. {TRADEMARK}</p>
        </section>
      </div>

      <Dialog open={!!notice} onClose={() => setNotice(null)} title={notice ? `${notice.name} license` : ""} wide>
        <pre className="max-h-[60vh] overflow-auto whitespace-pre-wrap rounded-[2px] bg-black/40 p-3 font-mono text-[12px] text-gd-text">{notice?.text || "License text not available."}</pre>
      </Dialog>
    </Page>
  );
}
