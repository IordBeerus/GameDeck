import type { Classification, LaunchConfig, ReleaseInfo } from "@/server/db/schema";

export type ClassifyInput = {
  name: string;
  description: string | null;
  topics: string[];
  language: string | null;
  homepage: string | null;
  hasPages: boolean | null;
  defaultBranch: string;
  /** file paths per ref (root-relative), e.g. { master: ["index.html", "js/app.js"], "gh-pages": [...] } */
  trees: Record<string, { path: string; size?: number }[]>;
  releases: ReleaseInfo[];
  readme: string | null;
};

const GAME_TOPICS = /^(game|games|gamedev|game-dev|game-development|html5-game|browser-game|javascript-game|js-game|canvas-game|webgl-game|web-game|phaser|phaser3|phaserjs|pixijs|threejs-game|js13k|js13kgames|homebrew|nes-homebrew|gb-homebrew|gameboy-homebrew|arcade|puzzle-game|platformer|retro-game|retrogaming|pixel-art|8-bit|indie-game|.*-game)$/i;
const HTML5_TOPICS = /^(html5|html5-game|browser-game|javascript-game|canvas|canvas-game|webgl|webgl-game|phaser|phaser3|pixijs|threejs|three-js|js13k|js13kgames|typescript-game|melonjs|kaboom|kaplay|excalibur|babylonjs|web-game)$/i;
const RETRO_TOPICS = /^(retro|retro-game|retrogaming|8-bit|8bit|16-bit|pixel-art|chiptune|arcade|nes|famicom|gameboy|game-boy|gbc|gbdk|homebrew|nes-homebrew|gb-homebrew|6502|z80)$/i;
const EMULATOR_HINT = /\b(emulator|emulation|emu)\b/i;
const NOT_A_GAME = /\b(engine|framework|library|template|tutorial|boilerplate|starter|toolkit|tracker|sdk|test rom|test suite|demo scene|editor)\b/i;

const ROM_EXT: Record<string, "nes" | "gb" | "gbc"> = { ".nes": "nes", ".gb": "gb", ".gbc": "gbc" };
const MAX_ROM_BYTES = 8 * 1024 * 1024;

function ext(p: string) {
  const m = p.toLowerCase().match(/\.[a-z0-9]+$/);
  return m ? m[0] : "";
}

function adapterFor(system: "nes" | "gb" | "gbc") {
  return system === "nes" ? "nes-jsnes" : "gb-wasmboy";
}

/** Choose the best static web build directory in a file tree. */
export function findStaticBuild(paths: string[]): { path: string; entry: string; signals: string[] } | null {
  const set = new Set(paths);
  const hasPkg = set.has("package.json");
  const candidates: { dir: string; score: number; why: string }[] = [];
  for (const p of paths) {
    if (!/(^|\/)index\.html?$/i.test(p)) continue;
    const dir = p.split("/").slice(0, -1).join("/");
    if (/(^|\/)(node_modules|test|tests|spec|examples?|samples?|docs\/api|coverage|\.github)(\/|$)/i.test(dir)) continue;
    let score = 0;
    let why = "";
    if (dir === "") {
      score = hasPkg ? 4 : 10;
      why = "index.html at repository root";
    } else if (/^(dist|build|docs|public_html|www|web|game|release|out)$/i.test(dir)) {
      score = 8;
      why = `prebuilt ${dir}/index.html`;
    } else if (dir === "public" && !hasPkg) {
      score = 5;
      why = "public/index.html";
    } else if (dir.split("/").length === 1) {
      score = 2;
      why = `${dir}/index.html`;
    } else continue;
    candidates.push({ dir, score, why });
  }
  if (!candidates.length) return null;
  candidates.sort((a, b) => b.score - a.score);
  const best = candidates[0];
  const entryFile = paths.find((p) => p === (best.dir ? `${best.dir}/index.html` : "index.html")) ? "index.html" : "index.htm";
  return { path: best.dir, entry: entryFile, signals: [best.why] };
}

export function classifyRepository(input: ClassifyInput): Classification {
  const signals: string[] = [];
  const topics = input.topics.map((t) => t.toLowerCase());
  const text = `${input.name} ${input.description ?? ""}`;
  let confidence = 0;

  const gameTopic = topics.some((t) => GAME_TOPICS.test(t));
  const gameWords = /\b(game|games|puzzle|arcade|platformer|shooter|racing|rpg|roguelike|adventure|homebrew)\b/i.test(text);
  if (gameTopic) {
    confidence += 0.3;
    signals.push("game topic");
  }
  if (gameWords) {
    confidence += 0.25;
    signals.push("game keywords in name/description");
  }
  if (NOT_A_GAME.test(text) && !gameWords) {
    confidence -= 0.4;
    signals.push("looks like a tool or library, not a game");
  }

  const unsupported = (reason: string, platform: Classification["platform"] = null, kind: Classification["kind"] = null): Classification => ({
    kind,
    platform,
    adapter: "none",
    confidence: Math.max(0, Math.min(1, confidence)),
    signals,
    unsupportedReason: reason,
    build: null,
  });

  const allPaths = Object.values(input.trees).flat().map((f) => f.path);
  // Engine exports GameDeck does not host.
  if (allPaths.some((p) => /\.(unityweb|data\.unityweb)$/i.test(p) || /(^|\/)Build\/[^/]+\.loader\.js$/.test(p) || /UnityLoader\.js$/i.test(p)) || topics.some((t) => /^unity(3d)?$/.test(t))) {
    signals.push("Unity project/export");
    return unsupported("Unity WebGL exports are not supported. GameDeck only hosts HTML5 games and retro homebrew ROMs.");
  }
  if (allPaths.some((p) => /(^|\/)project\.godot$/.test(p) || /\.pck$/i.test(p)) || topics.some((t) => /^godot/.test(t))) {
    signals.push("Godot project/export");
    return unsupported("Godot exports are not supported. GameDeck only hosts HTML5 games and retro homebrew ROMs.");
  }

  const looksLikeEmulator = (EMULATOR_HINT.test(text) || topics.some((t) => /emulator/.test(t))) && !/\bhomebrew\b/i.test(text);

  /* ── Retro homebrew ROM ─────────────────────────────── */
  let romBuild: LaunchConfig | null = null;
  const sortedReleases = [...input.releases].sort((a, b) => (b.publishedAt ?? "").localeCompare(a.publishedAt ?? ""));
  for (const rel of sortedReleases) {
    const asset = rel.assets.find((a) => ROM_EXT[ext(a.name)] && a.size > 0 && a.size <= MAX_ROM_BYTES);
    if (asset) {
      romBuild = { type: "rom", system: ROM_EXT[ext(asset.name)], source: "release", tag: rel.tag, asset: asset.name, url: asset.url };
      signals.push(`ROM in release ${rel.tag}`);
      break;
    }
  }
  if (!romBuild) {
    const roms = (input.trees[input.defaultBranch] ?? [])
      .filter((f) => ROM_EXT[ext(f.path)] && (f.size ?? 1) <= MAX_ROM_BYTES)
      .filter((f) => !/(^|\/)(tests?|test-roms?|testroms|examples?|samples?)(\/|$)/i.test(f.path))
      .sort((a, b) => {
        const pref = (p: string) => (/^(build|rom|roms|bin|dist|release|out)\//i.test(p) ? 0 : p.includes("/") ? 2 : 1);
        return pref(a.path) - pref(b.path);
      });
    if (roms.length) {
      romBuild = { type: "rom", system: ROM_EXT[ext(roms[0].path)], source: "repo", ref: input.defaultBranch, path: roms[0].path };
      signals.push(`ROM committed at ${roms[0].path}`);
    }
  }

  const retroTopic = topics.some((t) => RETRO_TOPICS.test(t));
  if (retroTopic) signals.push("retro topic");

  if (romBuild && romBuild.type === "rom") {
    if (looksLikeEmulator) return unsupported("Repository appears to be an emulator, not a game.", romBuild.system, "retro");
    confidence += 0.4;
    return {
      kind: "retro",
      platform: romBuild.system,
      adapter: adapterFor(romBuild.system),
      confidence: Math.max(0, Math.min(1, confidence)),
      signals,
      unsupportedReason: null,
      build: romBuild,
    };
  }

  const retroPlatform: Classification["platform"] = topics.some((t) => /^(nes|famicom|nes-homebrew|6502)$/.test(t))
    ? "nes"
    : topics.some((t) => /^(gbc)$/.test(t))
      ? "gbc"
      : topics.some((t) => /^(gameboy|game-boy|gbdk|gb-homebrew|gameboy-homebrew)$/.test(t))
        ? "gb"
        : null;

  /* ── HTML5 static build ─────────────────────────────── */
  const html5Topic = topics.some((t) => HTML5_TOPICS.test(t));
  const webLanguage = ["JavaScript", "TypeScript", "HTML", "CSS", "CoffeeScript", "Haxe", "Elm", "PureScript"].includes(input.language ?? "");
  if (html5Topic) {
    confidence += 0.2;
    signals.push("HTML5 topic");
  }
  if (webLanguage) {
    confidence += 0.1;
    signals.push(`${input.language} project`);
  }

  // Prefer a gh-pages branch (it is what the developer publishes), then a static build on the default branch.
  const refs = ["gh-pages", input.defaultBranch, ...Object.keys(input.trees)].filter((r, i, a) => a.indexOf(r) === i && input.trees[r]);
  for (const ref of refs) {
    const build = findStaticBuild(input.trees[ref].map((f) => f.path));
    if (!build) continue;
    const isRoot = build.path === "";
    const tree = input.trees[ref].map((f) => f.path);
    const needsBuildStep = isRoot && tree.includes("package.json") && !tree.some((p) => /\.(js|mjs)$/i.test(p) && !p.startsWith("src/") && !p.includes("node_modules"));
    if (needsBuildStep && ref !== "gh-pages") {
      signals.push(`${ref}: index.html needs a build step`);
      continue;
    }
    if (!webLanguage && !html5Topic && !gameWords && !gameTopic) continue;
    signals.push(...build.signals.map((s) => `${ref}: ${s}`));
    confidence += 0.25;
    if (retroTopic) signals.push("HTML5 retro-style game");
    return {
      kind: "html5",
      platform: "web",
      adapter: "html5-static",
      confidence: Math.max(0, Math.min(1, confidence)),
      signals,
      unsupportedReason: null,
      build: { type: "html5", ref, path: build.path, entry: build.entry },
    };
  }

  if (retroPlatform) {
    return unsupported("No ROM file was found in the repository or its releases, so browser play is unavailable.", retroPlatform, "retro");
  }
  if (webLanguage || html5Topic) {
    return unsupported("No prebuilt static web build (index.html) was found. GameDeck does not compile projects.", "web", "html5");
  }
  return unsupported("Not an HTML5 game or retro homebrew ROM.");
}
