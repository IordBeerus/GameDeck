# Third-party notices

GameDeck's source code does not include any game. Games are downloaded from their own repositories when an administrator approves them (`npm run games:install` or the worker). Each one remains the work of its developers; its store page shows attribution and a link to the source. GameDeck doesn't show games' licenses on its pages, so this file records the license of each seed game.

## Emulators served by the game host

Both emulators come from npm. The game host serves their unmodified distribution files at `/__gamedeck/emulators/`, together with their license texts. GameDeck's emulator pages load them as separate programs.

| Component | Version | License | Source |
| --- | --- | --- | --- |
| JSNES (NES emulator) | 3.1.0 | Apache License 2.0 | https://github.com/bfirsh/jsnes |
| WasmBoy (Game Boy / Game Boy Color emulator) | 0.7.1 | GNU GPL v3.0 or later | https://github.com/torch2424/wasmBoy |

- The JSNES license text is served at `/__gamedeck/emulators/LICENSE-jsnes.txt`.
- WasmBoy is distributed unmodified, built from the npm package `wasmboy@0.7.1`. Its complete corresponding source is at the repository above, tag `v0.7.1`. The license text is served at `/__gamedeck/emulators/LICENSE-wasmboy.txt`. If you modify WasmBoy, you must publish your changes under the GPL.

## Seed catalog

`seed/catalog-snapshot.json` contains metadata recorded from each repository through the GitHub API and git: description, topics, README text, license text, file list, releases and contributors. GameDeck uses it to build store pages without network access. README and license texts remain the work of their authors under each repository's license.

| Game | Repository | License | Notes |
| --- | --- | --- | --- |
| 2048 | [gabrielecirulli/2048](https://github.com/gabrielecirulli/2048) | MIT | |
| A Dark Room | [doublespeakgames/adarkroom](https://github.com/doublespeakgames/adarkroom) | MPL-2.0 | |
| Astray | [wwwtyro/Astray](https://github.com/wwwtyro/Astray) | Unlicense | |
| Breakout | [jakesgordon/javascript-breakout](https://github.com/jakesgordon/javascript-breakout) | MIT | Sound effects from The Freesound Project under CC BY-ND 2.0, served unmodified; author list linked from the game's LICENSE |
| Clumsy Bird | [ellisonleao/clumsy-bird](https://github.com/ellisonleao/clumsy-bird) | GPL-3.0 | Repository archived by its owner |
| HexGL | [BKcore/HexGL](https://github.com/BKcore/HexGL) | MIT | Code and resources MIT unless a file says otherwise |
| Hextris | [Hextris/hextris](https://github.com/Hextris/hextris) | GPL-3.0 | GitHub reports NOASSERTION; LICENSE.md is the GPL v3 text |
| JavaScript Racer | [jakesgordon/javascript-racer](https://github.com/jakesgordon/javascript-racer) | MIT | |
| Javascript Snakes | [jakesgordon/javascript-snakes](https://github.com/jakesgordon/javascript-snakes) | MIT | |
| Tower Game | [iamkun/tower_game](https://github.com/iamkun/tower_game) | MIT | Its page includes an analytics tag, which the game host blocks |
| 8-Bit Table Tennis | [mike42/8bit-table-tennis](https://github.com/mike42/8bit-table-tennis) | MIT | NES |
| Concentration Room | [pinobatch/croom-nes](https://github.com/pinobatch/croom-nes) | GPL-3.0-or-later | NES; the license allows exact iNES copies to be distributed without source |
| RoboRun | [heaven-hm/roborun-nes](https://github.com/heaven-hm/roborun-nes) | GPL-3.0 | NES; listed only: the game supports PAL/Dendy consoles only, and JSNES emulates NTSC |
| Thwaite | [pinobatch/thwaite-nes](https://github.com/pinobatch/thwaite-nes) | GPL-3.0-or-later | NES |
| robotfindskitten | [pinobatch/rfk-nes](https://github.com/pinobatch/rfk-nes) | Zlib | NES |
| Flooder | [Obalfour/Flooder](https://github.com/Obalfour/Flooder) | MIT | Game Boy Color |
| Tobu Tobu Girl | [SimonLarsen/tobutobugirl](https://github.com/SimonLarsen/tobutobugirl) | MIT (code), CC BY 4.0 (assets) | Listed only: no ROM is published, so it is not playable on GameDeck |
| Black Hole Square | [Quinten/black-hole-square](https://github.com/Quinten/black-hole-square) | MIT | js13k entry |
| BreakLock | [maxwellito/breaklock](https://github.com/maxwellito/breaklock) | MIT | LICENSE is on the main branch; the playable site is the gh-pages branch, served at its root |
| Elematter | [jackrugile/elematter-js13k](https://github.com/jackrugile/elematter-js13k) | MIT | js13k entry; the playable build is in `build/` |
| Elevator Saga | [magwo/elevatorsaga](https://github.com/magwo/elevatorsaga) | MIT | |
| Island Not Found | [SalvatorePreviti/js13k-2020](https://github.com/SalvatorePreviti/js13k-2020) | MIT | js13k 2020 entry; needs a keyboard and mouse |
| Radius Raid | [jackrugile/radius-raid-js13k](https://github.com/jackrugile/radius-raid-js13k) | MIT | js13k entry |
| Space Huggers | [KilledByAPixel/SpaceHuggers](https://github.com/KilledByAPixel/SpaceHuggers) | GPL-3.0 | |
| SpacePi | [jackrugile/spacepi-js13k](https://github.com/jackrugile/spacepi-js13k) | MIT | js13k entry |
| T-Rex Runner | [wayou/t-rex-runner](https://github.com/wayou/t-rex-runner) | BSD-3-Clause | Extracted from Chromium's source; Chromium's BSD license and copyright notice are kept |
| Double Action Blaster Guys | [NovaSquirrel/DABG](https://github.com/NovaSquirrel/DABG) | Zlib | NES; ROM from release v2 |
| Lunar Limit | [pubby/lunarlimit](https://github.com/pubby/lunarlimit) | MIT | NES; GitHub reports NOASSERTION, LICENSE.txt is MIT. A few files by Damian Yerrick under an all-permissive license; music and sounds by MovieMovies1 under CC BY 4.0 |
| Big2Small | [mdsteele/big2small](https://github.com/mdsteele/big2small) | GPL-3.0-or-later | Game Boy; ROM from release v1.0.0 |
| El Dueloroso | [ajgalan/el-dueloroso](https://github.com/ajgalan/el-dueloroso) | GPL-3.0 | Game Boy; ROM from release v1.2 |
| GB Corp. | [drludos/GBcorp](https://github.com/drludos/GBcorp) | MIT | Game Boy; the free Game Boy Competition 2021 release (1.0). The author sells an extended version separately; it is not included |
| JP | [gcoulby/JP](https://github.com/gcoulby/JP) | MIT | Game Boy; ROM committed under `build/` |
| PostBot | [MasterIV/PostBot](https://github.com/MasterIV/PostBot) | MIT | Game Boy; ROM committed in the repository |
| Renegade Rush | [QuinnPainter/Renegade-Rush](https://github.com/QuinnPainter/Renegade-Rush) | MIT | Game Boy; Game Boy Competition 2021 version |
| Rex Runner | [etdv-thevoid/rex-runner-gb](https://github.com/etdv-thevoid/rex-runner-gb) | MIT | Game Boy |
| CrossConnect | [QuinnPainter/CrossConnect](https://github.com/QuinnPainter/CrossConnect) | MIT | Game Boy Color |
| Escape Obliterizer Deluxe | [jcnmsg/Escape-Obliterizer-GBC](https://github.com/jcnmsg/Escape-Obliterizer-GBC) | GPL-3.0 | Game Boy Color; a remake of Nine Studios' Escape Obliterizer |
| Geometrix | [AntonioND/geometrix](https://github.com/AntonioND/geometrix) | GPL-3.0 | Game Boy Color; ROM committed in the repository |
| Rebound | [DevEd2/Rebound](https://github.com/DevEd2/Rebound) | MIT | Game Boy Color; Game Boy Competition 2021 demo |
| µCity | [AntonioND/ucity](https://github.com/AntonioND/ucity) | GPL-3.0-or-later | Game Boy Color; ROM from release v1.3 |

Repositories considered for the seed catalog and left out: games whose art, music or other assets are not under a license that allows redistribution (or say "all rights reserved"), repositories with no license, builds that need a compile step or load their libraries from other websites, and games based on other companies' trademarks.

GPL-licensed games are served from their public repositories at a pinned commit. Each store page links to that exact source. Store screenshots marked "Captured by GameDeck from the hosted build of …" are screenshots of the game running and carry that game's license.

## Offline edition (dist/GameDeck.html)

The single-file build contains each playable game's files, the two emulators above (unmodified) and screenshots. Each game's page in the file has attribution and a link to the exact source of the included build. To fit everything in one file, the builder changes some game assets, and records each change on the game's page:

- It leaves out files the game never loads, such as sources, tools, promo art and duplicate copies of the same audio or font in other formats.
- It re-encodes music longer than 45 seconds above 112 kbps to 96 kbps MP3, and converts FLAC/WAV files over 48 KB to MP3. With the seed catalog, this affects JavaScript Racer and Javascript Snakes (MIT), HexGL (MIT) and A Dark Room (MPL-2.0). The converted files stay under each game's license. The originals are in each repository at the linked commit.
- Breakout's CC BY-ND sound effects are already MP3 and are included unmodified.

Games that people add to the offline edition themselves are stored in their browser, not in the file, and are not covered by this list. For games added from a computer, the person states whether they made the game or have the right to use it, and the game's page shows that. Games added from a GitHub link aren't license-checked.

## npm dependencies

GameDeck also depends on npm packages: Next.js, React, Tailwind CSS, Drizzle ORM, Better Auth, Radix UI, Lucide icons, marked, sanitize-html, tar, playwright-core and others. Their licenses come with each package in `node_modules`. Run `npx license-checker --summary` for a full list.

## Trademarks

"Steam" and "Valve" are trademarks of Valve Corporation. GameDeck is an independent project that is not affiliated with, endorsed by or sponsored by Valve. The GameDeck name and logo in this repository are original.
