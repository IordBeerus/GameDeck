/**
 * Game adapter registry. An adapter knows how to turn an installed build into something
 * the player can run inside a sandboxed, cross-origin iframe served by the game host.
 * GameDeck supports HTML5 static builds, Unity WebGL exports and retro homebrew ROMs; everything else
 * resolves to the "none" adapter and browser play is disabled with an explanation.
 */
export type AdapterId = "html5-static" | "unity-webgl" | "nes-jsnes" | "gb-wasmboy" | "none";

export type Adapter = {
  id: AdapterId;
  label: string;
  description: string;
  kind: "html5" | "retro" | null;
  systems: string[];
  /** iframe sandbox tokens. allow-same-origin is safe because every game has its own origin. */
  sandbox: string;
  /** iframe permissions policy */
  allow: string;
  requirements: { webgl?: boolean; wasm?: boolean; audioWorklet?: boolean };
  touchControls: "game" | "overlay" | "none";
  offline: boolean;
  emulator?: { name: string; license: string; source: string; file: string };
};

const SANDBOX = "allow-scripts allow-same-origin allow-pointer-lock allow-forms allow-modals allow-downloads";
const ALLOW = "fullscreen; gamepad; autoplay; screen-wake-lock; accelerometer; gyroscope";

export const ADAPTERS: Record<AdapterId, Adapter> = {
  "html5-static": {
    id: "html5-static",
    label: "HTML5 (static build)",
    description: "A prebuilt HTML/JavaScript game (canvas, WebGL, Phaser, etc.) mirrored from the repository and served from its own isolated origin.",
    kind: "html5",
    systems: ["web"],
    sandbox: SANDBOX,
    allow: ALLOW,
    requirements: {},
    touchControls: "game",
    offline: true,
  },
  "unity-webgl": {
    id: "unity-webgl",
    label: "Unity WebGL export",
    description: "A game exported from Unity for the web (WebGL and WebAssembly), mirrored from the repository and served from its own isolated origin.",
    kind: "html5",
    systems: ["web"],
    sandbox: SANDBOX,
    allow: ALLOW,
    requirements: { webgl: true, wasm: true },
    touchControls: "game",
    offline: true,
  },
  "nes-jsnes": {
    id: "nes-jsnes",
    label: "NES homebrew (JSNES)",
    description: "An NES ROM published by its developer, run in the JSNES emulator (Apache-2.0).",
    kind: "retro",
    systems: ["nes"],
    sandbox: SANDBOX,
    allow: ALLOW,
    requirements: {},
    touchControls: "overlay",
    offline: true,
    emulator: { name: "JSNES", license: "Apache-2.0", source: "https://github.com/bfirsh/jsnes", file: "jsnes.min.js" },
  },
  "gb-wasmboy": {
    id: "gb-wasmboy",
    label: "Game Boy / Game Boy Color homebrew (WasmBoy)",
    description: "A Game Boy or Game Boy Color ROM published by its developer, run in the WasmBoy emulator (GPL-3.0-or-later, served unmodified).",
    kind: "retro",
    systems: ["gb", "gbc"],
    sandbox: SANDBOX,
    allow: ALLOW,
    requirements: { wasm: true },
    touchControls: "overlay",
    offline: true,
    emulator: { name: "WasmBoy", license: "GPL-3.0-or-later", source: "https://github.com/torch2424/wasmboy", file: "wasmboy.wasm.iife.js" },
  },
  none: {
    id: "none",
    label: "No browser build",
    description: "No compatible browser build is available for this repository.",
    kind: null,
    systems: [],
    sandbox: "",
    allow: "",
    requirements: {},
    touchControls: "none",
    offline: false,
  },
};

export function getAdapter(id: string | null | undefined): Adapter {
  return ADAPTERS[(id as AdapterId) ?? "none"] ?? ADAPTERS.none;
}

export function isPlayableAdapter(id: string | null | undefined) {
  return getAdapter(id).id !== "none";
}

/** Path (relative to the game origin) of the page to open: the configured entry for HTML5 builds. */
export function entryPath(launch: { type: string; entry?: string } | null | undefined) {
  if (launch?.type === "html5" && launch.entry && launch.entry !== "index.html") return launch.entry.split("/").map(encodeURIComponent).join("/");
  return "";
}
