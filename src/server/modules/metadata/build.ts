import type { BrowserCompat, Controls } from "@/server/db/schema";

const LATIN_MAP: Record<string, string> = { µ: "u", μ: "u", ø: "o", Ø: "o", æ: "ae", Æ: "ae", œ: "oe", Œ: "oe", ß: "ss", đ: "d", Đ: "d", ł: "l", Ł: "l", þ: "th", ð: "d" };

export function slugify(input: string) {
  return input
    .replace(/[µμøØæÆœŒßđĐłŁþð]/g, (c) => LATIN_MAP[c] ?? c)
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60) || "game";
}

const CASE_FIXES: Record<string, string> = {
  javascript: "JavaScript",
  typescript: "TypeScript",
  html5: "HTML5",
  html: "HTML",
  js: "JS",
  nes: "NES",
  gb: "GB",
  gbc: "GBC",
  webgl: "WebGL",
  "3d": "3D",
  "2d": "2D",
  rpg: "RPG",
  io: "IO",
};

const PLATFORM_SUFFIX = /[-_ ](nes|gb|gbc|gba|html5|js|web|browser)$/i;

function titleCaseRepoName(name: string) {
  const base = name.replace(PLATFORM_SUFFIX, "");
  if (/[A-Z]/.test(base) && !/[-_]/.test(base)) return base; // already intentionally cased (HexGL, Astray)
  return base
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((w) => CASE_FIXES[w.toLowerCase()] ?? (/^[A-Z0-9]+$/.test(w) && w.length <= 4 ? w : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(" ");
}

function normalizeForCompare(s: string) {
  return s.toLowerCase().replace(/[^a-z0-9]/g, "");
}

/**
 * Pick a display title. Prefer the README's H1 when it is short and plausibly the game's
 * name (e.g. "Concentration Room" for croom-nes), otherwise title-case the repo name.
 */
export function pickTitle(repoName: string, readmeTitle: string | null, description: string | null) {
  const fallback = titleCaseRepoName(repoName);
  if (!readmeTitle) return fallback;
  const t = readmeTitle
    .replace(/\s+[-–—|:].*$/, "")
    .replace(/^(the\s+)?source code (for|of)\s+/i, "")
    .replace(/\s+for (the )?(NES|Game ?Boy( Color)?|GBC?|Famicom)$/i, "")
    .replace(PLATFORM_SUFFIX, "")
    .trim();
  if (!t || t.length > 40 || /readme|introduction|overview|about|installation|getting started/i.test(t)) return fallback;
  const a = normalizeForCompare(t);
  const b = normalizeForCompare(repoName.replace(PLATFORM_SUFFIX, ""));
  if (a.includes(b) || b.includes(a)) return t;
  // README title differs from repo slug: accept it when the description mentions it (e.g. croom-nes → "Concentration Room").
  if (description && normalizeForCompare(description).includes(a)) return t;
  return fallback;
}

export function cleanDescription(text: string | null | undefined, max = 220) {
  if (!text) return "";
  const cleaned = text
    .replace(/^(the\s+)?source code (for|of)\s+/i, "")
    .replace(/:[a-z0-9_+-]+:/gi, "")
    .replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
  if (cleaned.length <= max) return cleaned;
  const cut = cleaned.slice(0, max);
  return `${cut.slice(0, cut.lastIndexOf(" ") > 80 ? cut.lastIndexOf(" ") : max).trim()}…`;
}

const TOPIC_TAGS: Record<string, string> = {
  "html5-game": "HTML5",
  html5: "HTML5",
  canvas: "Canvas",
  "canvas-game": "Canvas",
  webgl: "WebGL",
  threejs: "WebGL",
  "three-js": "WebGL",
  phaser: "Phaser",
  phaser3: "Phaser",
  pixijs: "PixiJS",
  melonjs: "melonJS",
  js13k: "js13k",
  js13kgames: "js13k",
  typescript: "TypeScript",
  "pixel-art": "Pixel Graphics",
  "8-bit": "8-Bit",
  retro: "Retro",
  "retro-game": "Retro",
  retrogaming: "Retro",
  arcade: "Arcade",
  multiplayer: "Multiplayer",
  "local-multiplayer": "Local Multiplayer",
  roguelike: "Roguelike",
  homebrew: "Homebrew",
  "nes-homebrew": "Homebrew",
  "gb-homebrew": "Homebrew",
  nes: "NES",
  famicom: "NES",
  gameboy: "Game Boy",
  "game-boy": "Game Boy",
  gbc: "Game Boy Color",
  "puzzle-game": "Puzzle",
  "2048-game": "Puzzle",
  "flappy-bird": "Casual",
  "text-adventure": "Text-Based",
  "idle-game": "Idle",
  "incremental-game": "Idle",
  "mobile-game": "Mobile Friendly",
  pwa: "Offline",
};

const GENRE_KEYWORDS: [string, RegExp][] = [
  ["Puzzle", /\b(puzzle|2048|match-?3|sokoban|maze|tetris|sudoku|minesweeper|matching|picross|nonogram)\b/i],
  ["Racing", /\b(racing|racer|race|kart|outrun|driving)\b/i],
  ["Platformer", /\b(platformer|platform game|jump ?n ?run|side-?scroller)\b/i],
  ["Shooter", /\b(shooter|shmup|shoot ?'?em ?up|bullet hell|space invaders)\b/i],
  ["Action", /\b(action|beat ?'?em ?up|fighting|hack and slash|missile)\b/i],
  ["Arcade", /\b(arcade|breakout|snake|pong|flappy|asteroids|pac-?man)\b/i],
  ["Strategy", /\b(strategy|tower defense|rts|tactics|4x)\b/i],
  ["RPG", /\b(rpg|role-?playing|roguelike|dungeon)\b/i],
  ["Adventure", /\b(adventure|text adventure|interactive fiction|point and click|exploration)\b/i],
  ["Card", /\b(card game|solitaire|deck|concentration|memory game)\b/i],
  ["Sports", /\b(sports?|tennis|football|soccer|golf|basketball|table tennis|ping ?pong)\b/i],
  ["Simulation", /\b(simulation|simulator|tycoon|city builder|idle|incremental|clicker)\b/i],
];

export function deriveTags(topics: string[], extra: string[] = []) {
  const tags = new Set<string>(extra);
  for (const t of topics) {
    const mapped = TOPIC_TAGS[t.toLowerCase()];
    if (mapped) tags.add(mapped);
  }
  return [...tags].slice(0, 12);
}

export function guessGenres(topics: string[], text: string) {
  const hay = `${topics.join(" ")} ${text}`;
  const genres = GENRE_KEYWORDS.filter(([, re]) => re.test(hay)).map(([g]) => g);
  return genres.length ? genres.slice(0, 3) : ["Casual"];
}

export const EMULATOR_CONTROLS: Record<string, Controls> = {
  "nes-jsnes": {
    source: "emulator",
    items: [
      { action: "D-pad", keys: "Arrow keys" },
      { action: "A", keys: "X" },
      { action: "B", keys: "Z" },
      { action: "Start", keys: "Enter" },
      { action: "Select", keys: "Right Ctrl" },
      { action: "Turbo A / Turbo B", keys: "S / A" },
      { action: "Player 2 D-pad", keys: "Numpad 8 / 4 / 6 / 2" },
    ],
    notes: "Standard gamepads are mapped automatically. On touch screens GameDeck shows an on-screen controller.",
  },
  "gb-wasmboy": {
    source: "emulator",
    items: [
      { action: "D-pad", keys: "Arrow keys or WASD" },
      { action: "A", keys: "X" },
      { action: "B", keys: "Z" },
      { action: "Start", keys: "Enter" },
      { action: "Select", keys: "Shift or Tab" },
    ],
    notes: "Standard gamepads are mapped automatically. On touch screens GameDeck shows an on-screen controller.",
  },
};

export function browserCompatFor(adapter: string, signals: { text: string; topics: string[] }): BrowserCompat {
  const hay = `${signals.text} ${signals.topics.join(" ")}`;
  const isEmu = adapter === "nes-jsnes" || adapter === "gb-wasmboy";
  return {
    webgl: adapter === "unity-webgl" || /\b(webgl|three\.?js|threejs|babylon|3d)\b/i.test(hay),
    wasm: adapter === "gb-wasmboy" || adapter === "unity-webgl" || /\b(wasm|webassembly|emscripten)\b/i.test(hay),
    audio: true,
    touch: isEmu || /\b(touch|mobile|swipe|tap)\b/i.test(hay),
    gamepad: isEmu || /\b(gamepad|controller|joypad)\b/i.test(hay),
    keyboard: true,
    mouse: !isEmu,
  };
}

export const PLATFORM_LABELS: Record<string, string> = {
  web: "HTML5",
  nes: "NES homebrew",
  gb: "Game Boy homebrew",
  gbc: "Game Boy Color homebrew",
};
