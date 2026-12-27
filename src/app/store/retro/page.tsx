import { Cpu, Gamepad2, Monitor } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { CapsuleRow, GameRow } from "@/components/game/game-card";
import { StoreNav } from "@/components/nav/store-nav";
import { GameArt } from "@/components/ui/game-art";
import { EmptyState, PageContainer, SectionHeading } from "@/components/ui/misc";
import { listGames } from "@/server/modules/catalog/queries";

export const metadata: Metadata = { title: "Retro Arcade" };
export const dynamic = "force-dynamic";

export default async function RetroPage() {
  const [nes, gb, retroHtml5] = await Promise.all([
    listGames({ platform: "nes", pageSize: 24, sort: "relevance" }),
    listGames({ platform: "gb", pageSize: 24, sort: "relevance" }),
    listGames({ platform: "html5", tag: "retro", pageSize: 24, sort: "stars" }),
  ]);
  const hero = [...nes.items, ...gb.items].find((g) => g.playable && g.art.capsule);
  return (
    <div className="relative">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[600px] bg-[radial-gradient(ellipse_at_top,rgba(120,60,200,0.35),transparent_65%)]" aria-hidden />
      <Suspense>
        <StoreNav />
      </Suspense>
      <PageContainer className="relative space-y-10">
        <section className="relative overflow-hidden rounded-[2px] shadow-2xl shadow-black/50">
          <div className="absolute inset-0">{hero && <GameArt src={hero.art.capsule} title={hero.title} slug={hero.slug} platform={hero.platform} className="opacity-40 blur-[1px]" sizes="1200px" priority />}</div>
          <div className="absolute inset-0 bg-[repeating-linear-gradient(0deg,rgba(0,0,0,.25)_0_2px,transparent_2px_4px)]" aria-hidden />
          <div className="relative bg-gradient-to-r from-[#12081f]/95 via-[#1c0f35]/80 to-transparent px-6 py-12 md:px-10 md:py-16">
            <p className="text-[12px] font-bold uppercase tracking-[0.3em] text-[#f0c040]">GameDeck Retro Arcade</p>
            <h1 className="mt-2 max-w-xl font-[family-name:var(--font-display)] text-4xl leading-tight text-white md:text-5xl">Homebrew classics and retro-style games, in your browser.</h1>
            <p className="mt-3 max-w-xl text-[15px] text-[#d6c8ff]">
              Open-source NES and Game Boy homebrew run in built-in emulators (JSNES and WasmBoy) using ROMs their developers publish on GitHub. No commercial ROMs — only homebrew from its own developers.
            </p>
            <div className="mt-6 flex flex-wrap gap-3 text-[13px] text-[#e6dcff]">
              <span className="flex items-center gap-1.5 rounded-[2px] bg-white/10 px-3 py-1.5"><Monitor className="h-4 w-4" /> {nes.total} NES</span>
              <span className="flex items-center gap-1.5 rounded-[2px] bg-white/10 px-3 py-1.5"><Gamepad2 className="h-4 w-4" /> {gb.total} Game Boy</span>
              <span className="flex items-center gap-1.5 rounded-[2px] bg-white/10 px-3 py-1.5"><Cpu className="h-4 w-4" /> {retroHtml5.total} retro-style HTML5</span>
            </div>
          </div>
        </section>

        <section>
          <SectionHeading title="NES homebrew" href="/store/browse?platform=nes" />
          {nes.items.length ? <CapsuleRow games={nes.items} label="NES homebrew" /> : <EmptyState title="No NES games yet" />}
        </section>
        <section>
          <SectionHeading title="Game Boy & Game Boy Color homebrew" href="/store/browse?platform=gb" />
          {gb.items.length ? (
            <div className="flex flex-col gap-1.5">
              {gb.items.map((g) => (
                <GameRow key={g.id} game={g} />
              ))}
            </div>
          ) : (
            <EmptyState title="No Game Boy games yet" />
          )}
        </section>
        <section>
          <SectionHeading title="Retro-style HTML5" href="/store/browse?tag=retro&platform=html5" />
          {retroHtml5.items.length ? <CapsuleRow games={retroHtml5.items} label="Retro-style HTML5" /> : <EmptyState title="Nothing here yet" />}
        </section>
        <p className="text-[12px] text-gd-dim">
          Emulators: <a className="gd-link" href="https://github.com/bfirsh/jsnes" target="_blank" rel="noreferrer">JSNES</a> (Apache-2.0) and{" "}
          <a className="gd-link" href="https://github.com/torch2424/wasmboy" target="_blank" rel="noreferrer">WasmBoy</a> (GPL-3.0-or-later, served unmodified). See{" "}
          <Link className="gd-link" href="/about#attribution">attribution</Link>.
        </p>
      </PageContainer>
    </div>
  );
}
