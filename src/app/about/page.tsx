import type { Metadata } from "next";
import Link from "next/link";
import { PageContainer } from "@/components/ui/misc";

export const metadata: Metadata = { title: "About" };

export default function AboutPage() {
  return (
    <PageContainer className="max-w-[860px] pt-8">
      <article className="gd-prose">
        <h1 className="!mt-0 !border-0 !text-[28px] !normal-case">About GameDeck</h1>
        <p>
          GameDeck is a storefront and browser library for open-source games. It discovers HTML5 games and retro homebrew on GitHub, builds store pages from each project&apos;s own README, license and files, and lets you play supported games instantly in your browser.
        </p>
        <p>
          GameDeck is an independent project. It is not affiliated with, endorsed by or connected to Valve Corporation or Steam, and it doesn&apos;t sell anything — every game is free.
        </p>
        <h2 id="how">How games get here</h2>
        <ul>
          <li>A background job searches GitHub for HTML5 browser games and retro homebrew (NES, Game Boy) using GitHub&apos;s documented API, with caching and rate limiting.</li>
          <li>Each repository&apos;s license is checked. A public repository alone does not grant the right to host a game, so only licenses that allow redistribution qualify, and every game is reviewed by an administrator before it appears in the store.</li>
          <li>GameDeck only hosts prebuilt files the developer published — a static web build, or a ROM from the repository or its releases. It never compiles projects, and games without a compatible build are labeled “No browser build”.</li>
        </ul>
        <h2 id="licenses">Licenses &amp; attribution</h2>
        <p>
          Every game page shows its license, a link to its source code, the full license text, and attribution for its description and images. Store screenshots come from the project&apos;s README or are captured from the hosted build; games without licensed artwork get an original generated cover.
        </p>
        <p>
          Retro homebrew runs in two open-source emulators: <a href="https://github.com/bfirsh/jsnes">JSNES</a> (Apache-2.0) for NES and <a href="https://github.com/torch2424/wasmboy">WasmBoy</a> (GPL-3.0-or-later) for Game Boy and Game Boy Color. WasmBoy is served unmodified as a separate program; its source code is available at the link above.
        </p>
        <h2 id="privacy">Privacy &amp; safety</h2>
        <ul>
          <li>Games run in a sandboxed frame on their own web address, separate from GameDeck, so they can&apos;t read your account or act as you.</li>
          <li>Hosted games can&apos;t load third-party scripts or trackers.</li>
          <li>You control who sees your profile, library and “currently playing” status in <Link href="/settings?tab=privacy">privacy settings</Link>, and you can delete your account at any time.</li>
          <li>Ratings, player counts and activity shown on GameDeck come only from real GameDeck players. GitHub stars are labeled as GitHub stars.</li>
        </ul>
        <h2 id="community">Community guidelines</h2>
        <p>Be respectful, stay on topic, don&apos;t post spoilers without warning, and don&apos;t share personal information. Use the Report button on any review, post, screenshot, message or profile that breaks these rules — moderators review every report.</p>
      </article>
    </PageContainer>
  );
}
