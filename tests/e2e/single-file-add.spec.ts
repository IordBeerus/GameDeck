/**
 * Adding games to the offline edition (dist/GameDeck.html): from files, a folder and a GitHub link.
 * GitHub is replaced by a local mock (page.route), so these tests never contact github.com.
 */
import { existsSync, mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { expect, test, type Page, type Route } from "@playwright/test";
import { zipSync } from "fflate";
import { brotliCompressSync, gzipSync } from "node:zlib";

const FILE = path.resolve("dist/GameDeck.html");
const URL = `file://${FILE}`;
test.skip(!existsSync(FILE), "dist/GameDeck.html not built (npm run single-file)");
test.describe.configure({ mode: "serial" });

const MIT = "MIT License\n\nCopyright (c) 2024 Tester\n\nPermission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the \"Software\"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software.\n\nThe above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.\n";

/** A tiny game that draws to a canvas and tries (and must fail) to reach GitHub. */
const GAME_HTML = `<!doctype html><html><head><meta charset="utf-8"><title>Test Square</title><meta name="description" content="Move the square around."></head>
<body style="margin:0;background:#123"><canvas id="c" width="320" height="200"></canvas><script src="js/game.js"></script></body></html>`;
const GAME_JS = `const c = document.getElementById("c").getContext("2d");
let x = 0; (function loop(){ c.fillStyle="#123"; c.fillRect(0,0,320,200); c.fillStyle="#6cf"; c.fillRect(x,80,40,40); x=(x+2)%320; requestAnimationFrame(loop); })();
fetch("https://api.github.com/zen").then(() => { document.title = "REACHED GITHUB"; }).catch(() => {});`;

function nesRom() {
  const header = Buffer.from([0x4e, 0x45, 0x53, 0x1a, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  const prg = Buffer.alloc(16384, 0xea);
  prg.set([0x4c, 0x00, 0x80], 0); // JMP $8000
  prg.set([0x00, 0x80, 0x00, 0x80, 0x00, 0x80], 0x3ffa); // NMI, RESET, IRQ → $8000
  return Buffer.concat([header, prg, Buffer.alloc(8192)]);
}

function gbRom() {
  const rom = Buffer.alloc(32768);
  rom.set([0xce, 0xed, 0x66, 0x66, 0xcc, 0x0d, 0x00, 0x0b, 0x03, 0x73, 0x00, 0x83, 0x00, 0x0c, 0x00, 0x0d, 0x00, 0x08, 0x11, 0x1f, 0x88, 0x89, 0x00, 0x0e, 0xdc, 0xcc, 0x6e, 0xe6, 0xdd, 0xdd, 0xd9, 0x99, 0xbb, 0xbb, 0x67, 0x63, 0x6e, 0x0e, 0xec, 0xcc, 0xdd, 0xdc, 0x99, 0x9f, 0xbb, 0xb9, 0x33, 0x3e], 0x104);
  rom.write("TESTGB", 0x134, "ascii");
  rom.set([0x00, 0xc3, 0x50, 0x01], 0x100); // NOP; JP $0150
  rom.set([0x18, 0xfe], 0x150); // JR -2
  let x = 0;
  for (let i = 0x134; i <= 0x14c; i++) x = (x - rom[i] - 1) & 0xff;
  rom[0x14d] = x;
  return rom;
}

/**
 * A stand-in for a Unity WebGL export built without decompression fallback: Build/*.br and *.gz files that
 * a web server would send with Content-Encoding. Its "loader" checks what Unity's loader relies on.
 */
const UNITY_HTML = `<!DOCTYPE html><html lang="en-us"><head><meta charset="utf-8"><title>Unity WebGL Player | Brick Bounce</title></head>
<body><div id="unity-container"><canvas id="unity-canvas" width="320" height="200"></canvas></div>
<script>var config = { dataUrl: "Build/Bounce.data.br", frameworkUrl: "Build/Bounce.framework.js.gz", codeUrl: "Build/Bounce.wasm.br", companyName: "Tester", productName: "Brick Bounce", productVersion: "1.0" };</script>
<script src="Build/Bounce.loader.js"></script></body></html>`;
const UNITY_LOADER = `(async () => {
  const out = [];
  try {
    new URL("StreamingAssets", document.URL); // Unity's loader does this; document.URL is about:srcdoc in the player
    out.push(typeof window.caches === "undefined" ? "nocache" : "cache");
    out.push(await (await fetch(config.dataUrl)).text());
    const res = await fetch(config.codeUrl);
    out.push(res.headers.get("content-type"));
    await WebAssembly.instantiateStreaming(res);
    out.push("wasm");
    await new Promise((ok, fail) => { const s = document.createElement("script"); s.src = config.frameworkUrl; s.onload = ok; s.onerror = fail; document.body.appendChild(s); });
    out.push(window.__framework);
    const c = document.getElementById("unity-canvas").getContext("2d"); c.fillStyle = "#3a7"; c.fillRect(20, 20, 120, 80);
    document.title = out.join(" ");
  } catch (e) { document.title = "FAIL " + out.join(" ") + " " + e.message; }
})();`;
const unityFiles = (prefix = "") => ({
  [`${prefix}index.html`]: Buffer.from(UNITY_HTML),
  [`${prefix}Build/Bounce.loader.js`]: Buffer.from(UNITY_LOADER),
  [`${prefix}Build/Bounce.data.br`]: brotliCompressSync(Buffer.from("DATA-OK")),
  [`${prefix}Build/Bounce.wasm.br`]: brotliCompressSync(Buffer.from([0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00])),
  [`${prefix}Build/Bounce.framework.js.gz`]: gzipSync(Buffer.from("window.__framework = 'FW-OK';")),
  [`${prefix}TemplateData/style.css`]: Buffer.from("body{margin:0}"),
});
const UNITY_OK = "nocache DATA-OK application/wasm wasm FW-OK";

/** A game that keeps a counter in IndexedDB, with an index and binary data, like Emscripten's IDBFS. */
const IDB_HTML = `<!doctype html><title>IDB 0</title><body><canvas width=100 height=100></canvas><script>
const req = indexedDB.open("gd-test", 1);
req.onupgradeneeded = () => { const s = req.result.createObjectStore("files", { keyPath: "id" }); s.createIndex("timestamp", "timestamp"); };
req.onsuccess = () => {
  const tx = req.result.transaction("files", "readwrite"); const store = tx.objectStore("files"); let n = 0;
  store.index("timestamp").openKeyCursor().onsuccess = (e) => {
    const c = e.target.result;
    if (c) { n++; c.continue(); return; }
    store.put({ id: "f" + n, timestamp: Date.now(), bytes: new Uint8Array([n, 7, 9]) });
    store.get("f0").onsuccess = (g) => { document.title = "IDB " + (n + 1) + (g.target.result && g.target.result.bytes instanceof Uint8Array ? " bytes" : ""); };
  };
};
</script></body>`;

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFklEQVR4nGNgYPj/n4GBgYGJgYEBAA8AAgHOu6yoAAAAAElFTkSuQmCC", "base64");

async function open(page: Page, route = "/") {
  await page.addInitScript(() => {
    (window as unknown as { __gd: { type: string }[] }).__gd = [];
    window.addEventListener("message", (e) => {
      const d = e.data;
      if (d && d.source === "gamedeck-game") (window as unknown as { __gd: unknown[] }).__gd.push({ type: d.type, url: d.url });
    });
  });
  await page.goto(`${URL}#${route}`);
  await expect(page.getByRole("link", { name: "GameDeck store home" })).toBeVisible();
}
/** The document title of the running game (inside the player's frame). */
const gameTitle = (page: Page, timeout = 20_000) =>
  expect.poll(async () => {
    const f = page.frames().find((x) => x.url() === "about:srcdoc");
    return f ? await f.title().catch(() => "") : "";
  }, { timeout });

async function waitForGame(page: Page) {
  await page.waitForFunction(() => (window as unknown as { __gd: { type: string }[] }).__gd.some((m) => m.type === "gamedeck:loaded"), null, { timeout: 45_000 });
}

test("adds an HTML5 game from a .zip, plays it offline and keeps it after a reload", async ({ page }) => {
  const zip = zipSync({
    "test-square/index.html": new TextEncoder().encode(GAME_HTML),
    "test-square/js/game.js": new TextEncoder().encode(GAME_JS),
    "test-square/LICENSE": new TextEncoder().encode(MIT),
    "test-square/.DS_Store": new Uint8Array([0, 1, 2]),
    "__MACOSX/test-square/._index.html": new Uint8Array([0]),
  });
  let githubHits = 0;
  await page.route("https://api.github.com/**", (r) => {
    githubHits++;
    return r.fulfill({ status: 200, body: "{}", headers: { "access-control-allow-origin": "*" } });
  });
  await open(page, "/add");
  await page.getByTestId("add-file-input").setInputFiles({ name: "test-square.zip", mimeType: "application/zip", buffer: Buffer.from(zip) });
  await expect(page.getByLabel("Title")).toHaveValue("Test Square");
  await expect(page.getByLabel("Short description")).toHaveValue("Move the square around.");
  await expect(page.getByText("MIT License", { exact: true })).toBeVisible();
  // The rights question must be answered first.
  await expect(page.getByRole("button", { name: "Add to GameDeck" })).toBeDisabled();
  await page.getByLabel("Developer").fill("Tester");
  await page.getByRole("radio", { name: "I made this game" }).check();
  await page.getByRole("button", { name: "Add to GameDeck" }).click();

  await expect(page.getByRole("heading", { level: 1, name: "Test Square" })).toBeVisible();
  await expect(page.getByText("Added by you · saved in this browser")).toBeVisible();
  await expect(page.getByText("You said you made this game.")).toBeVisible();
  await expect(page).toHaveURL(/#\/game\/test-square$/);

  await page.getByRole("button", { name: /Play now/ }).click();
  await waitForGame(page);
  await page.waitForTimeout(800);
  // The game tried to reach api.github.com: the player frame's policy stops it before it leaves the browser.
  expect(githubHits).toBe(0);
  await gameTitle(page).toBe("Test Square");
  await expect(page.getByRole("button", { name: /1 blocked|issue/ })).toBeVisible();

  // Screenshot → cover.
  await page.getByRole("button", { name: "Take a screenshot" }).click();
  await page.getByRole("button", { name: "Use as cover" }).click();
  await expect(page.getByText("Cover updated")).toBeVisible();

  await page.reload();
  await page.goto(`${URL}#/game/test-square`);
  await expect(page.getByRole("heading", { level: 1, name: "Test Square" })).toBeVisible();
  await expect(page.getByRole("img", { name: "Test Square screenshot 1" })).toBeVisible();
  await page.goto(`${URL}#/browse?f=added`);
  await expect(page.getByText("1 result")).toBeVisible();
  await page.goto(`${URL}#/`);
  await expect(page.getByRole("heading", { name: "Games you added" })).toBeVisible();
});

test("adds a NES ROM and a folder, edits, downloads and removes added games", async ({ page }) => {
  await open(page, "/add");
  await page.getByTestId("add-file-input").setInputFiles({ name: "loop-test.nes", mimeType: "application/octet-stream", buffer: nesRom() });
  await expect(page.getByLabel("Title")).toHaveValue("Loop Test");
  await expect(page.getByText("NES ROM")).toBeVisible();
  await page.getByRole("radio", { name: "Its license allows copying it" }).check();
  await page.getByRole("button", { name: "Add to GameDeck" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Loop Test" })).toBeVisible();
  await page.getByRole("button", { name: /Play now/ }).click();
  await waitForGame(page);
  await page.getByRole("button", { name: /Exit/ }).click();

  // Edit details.
  await page.getByRole("button", { name: "Edit details" }).click();
  await page.getByLabel("Title").fill("Loop Forever");
  await page.getByLabel("Genre").fill("Puzzle");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Loop Forever" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Puzzle" }).first()).toBeVisible();

  // Download as .zip.
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download .zip" }).click();
  expect((await download).suggestedFilename()).toBe("loop-test.zip");

  // A folder.
  const dir = mkdtempSync(path.join(os.tmpdir(), "gd-folder-"));
  mkdirSync(path.join(dir, "js"));
  writeFileSync(path.join(dir, "index.html"), GAME_HTML.replace("Test Square", "Folder Square"));
  writeFileSync(path.join(dir, "js", "game.js"), GAME_JS);
  await page.goto(`${URL}#/add`);
  await page.getByTestId("add-folder-input").setInputFiles(dir);
  await expect(page.getByLabel("Title")).toHaveValue("Folder Square");
  await page.getByRole("radio", { name: "I made this game" }).check();
  await page.getByRole("button", { name: "Add to GameDeck" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Folder Square" })).toBeVisible();

  // Remove one.
  await page.getByRole("button", { name: "Remove", exact: true }).click();
  await page.getByRole("button", { name: "Remove game" }).click();
  await expect(page.getByText("Folder Square was removed")).toBeVisible();
  await page.goto(`${URL}#/game/folder-square`);
  await expect(page.getByText("This game isn't in this file")).toBeVisible();

  // Unsupported files are explained.
  await page.goto(`${URL}#/add`);
  await page.getByTestId("add-file-input").setInputFiles({ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("hello") });
  await expect(page.getByText(/GameDeck can add a game's folder or \.zip/)).toBeVisible();
  await page.getByTestId("add-file-input").setInputFiles({ name: "bad.nes", mimeType: "application/octet-stream", buffer: Buffer.from("not a rom at all, just text padding the file out a bit") });
  await expect(page.getByText(/bad\.nes can't run here/)).toBeVisible();

  // Settings shows them and can remove all.
  await page.goto(`${URL}#/settings`);
  await expect(page.getByText(/^1 game/)).toBeVisible();
  await page.getByRole("button", { name: "Remove all added games" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Remove all", exact: true }).click();
  await expect(page.getByText("You haven't added any games.")).toBeVisible();
});

test("adds a Unity WebGL export from a .zip and unpacks its Brotli and gzip files", async ({ page }) => {
  await open(page, "/add");
  const zip = zipSync(Object.fromEntries(Object.entries(unityFiles("WebGL Build/")).map(([k, v]) => [k, new Uint8Array(v)])));
  await page.getByTestId("add-file-input").setInputFiles({ name: "brick-bounce.zip", mimeType: "application/zip", buffer: Buffer.from(zip) });
  await expect(page.getByLabel("Title")).toHaveValue("Brick Bounce");
  await expect(page.getByText("Unity WebGL game", { exact: true })).toBeVisible();
  await expect(page.getByLabel("Developer")).toHaveValue("Tester");
  await page.getByRole("radio", { name: "I made this game" }).check();
  await page.getByRole("button", { name: "Add to GameDeck" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Brick Bounce" })).toBeVisible();
  await expect(page.getByText("Unity WebGL game, runs in your browser")).toBeVisible();
  await expect(page.getByRole("link", { name: "Unity", exact: true })).toBeVisible();
  await page.getByRole("button", { name: /Play now/ }).click();
  await waitForGame(page);
  await gameTitle(page).toBe(UNITY_OK);
  await expect(page.getByText("Unity WebGL", { exact: true })).toBeVisible();

  // A Unity project that hasn't been exported is explained.
  await page.goto(`${URL}#/add`);
  const project = zipSync({ "MyGame/Assets/Scenes/Main.unity": new Uint8Array([1]), "MyGame/ProjectSettings/ProjectVersion.txt": new TextEncoder().encode("m_EditorVersion: 6000.0.1f1"), "MyGame/Assets/WebGLTemplates/T/index.html": new TextEncoder().encode("<html></html>") });
  await page.getByTestId("add-file-input").setInputFiles({ name: "MyGame.zip", mimeType: "application/zip", buffer: Buffer.from(project) });
  await expect(page.getByText(/This is a Unity project, not a WebGL export/)).toBeVisible();
});

test("keeps a game's IndexedDB data between visits", async ({ page }) => {
  await open(page, "/add");
  await page.getByTestId("add-file-input").setInputFiles({ name: "idb-counter.html", mimeType: "text/html", buffer: Buffer.from(IDB_HTML) });
  await page.getByLabel("Title").fill("IDB Counter");
  await page.getByRole("radio", { name: "I made this game" }).check();
  await page.getByRole("button", { name: "Add to GameDeck" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "IDB Counter" })).toBeVisible();
  await page.getByRole("button", { name: /Play now/ }).click();
  await gameTitle(page).toBe("IDB 1 bytes");
  await page.waitForTimeout(800); // the save is written shortly after the change
  await page.getByRole("button", { name: /Exit/ }).click();
  await page.getByRole("button", { name: /Play (now|again)/ }).click();
  await gameTitle(page).toBe("IDB 2 bytes");
  await page.waitForTimeout(800);
  await page.reload();
  await gameTitle(page).toBe("IDB 3 bytes");
});

/* ───────────── GitHub (mocked) ───────────── */

const json = (route: Route, body: unknown, status = 200) =>
  route.fulfill({
    status,
    contentType: "application/json",
    body: JSON.stringify(body),
    headers: { "access-control-allow-origin": "*", "access-control-expose-headers": "x-ratelimit-remaining, x-ratelimit-limit, x-ratelimit-reset", "x-ratelimit-remaining": "55", "x-ratelimit-limit": "60", "x-ratelimit-reset": String(Math.floor(Date.now() / 1000) + 1800) },
  });
const file = (route: Route, body: string | Buffer, contentType = "text/plain") => route.fulfill({ status: 200, body, contentType, headers: { "access-control-allow-origin": "*" } });

function repo(name: string, extra: Record<string, unknown> = {}) {
  return {
    name,
    full_name: `tester/${name}`,
    html_url: `https://github.com/tester/${name}`,
    description: "A hopping game for the browser",
    homepage: null,
    topics: ["html5-game"],
    language: "JavaScript",
    has_pages: true,
    default_branch: "main",
    stargazers_count: 12,
    forks_count: 3,
    archived: false,
    fork: false,
    created_at: "2023-04-01T10:00:00Z",
    pushed_at: "2024-02-03T10:00:00Z",
    license: { spdx_id: "MIT" },
    owner: { login: "tester", html_url: "https://github.com/tester" },
    ...extra,
  };
}

async function mockGithub(page: Page) {
  const raws: string[] = [];
  await page.route("https://api.github.com/**", (route) => {
    const u = new globalThis.URL(route.request().url());
    const p = u.pathname;
    if (p === "/repos/tester/sky-hop") return json(route, repo("sky-hop"));
    if (p === "/repos/tester/sky-hop/branches") return json(route, [{ name: "main", commit: { sha: "a".repeat(40) } }, { name: "gh-pages", commit: { sha: "b".repeat(40) } }]);
    if (p === `/repos/tester/sky-hop/git/trees/${"a".repeat(40)}`)
      return json(route, { truncated: false, tree: [{ path: "README.md", type: "blob", size: 80 }, { path: "LICENSE", type: "blob", size: 300 }, { path: "src", type: "tree" }, { path: "src/game.ts", type: "blob", size: 100 }, { path: "package.json", type: "blob", size: 50 }, { path: "img/shot.png", type: "blob", size: PNG.length }] });
    if (p === `/repos/tester/sky-hop/git/trees/${"b".repeat(40)}`)
      return json(route, { truncated: false, tree: [{ path: "index.html", type: "blob", size: GAME_HTML.length }, { path: "js", type: "tree" }, { path: "js/game.js", type: "blob", size: GAME_JS.length }, { path: "art.psd", type: "blob", size: 999999 }] });
    if (p === "/repos/tester/no-license") return json(route, repo("no-license", { license: null }));
    if (p === "/repos/tester/no-license/branches") return json(route, [{ name: "main", commit: { sha: "c".repeat(40) } }]);
    if (p === `/repos/tester/no-license/git/trees/${"c".repeat(40)}`) return json(route, { truncated: false, tree: [{ path: "index.html", type: "blob", size: 10 }] });
    if (p === "/repos/tester/unity-bounce") return json(route, repo("unity-bounce", { topics: [], language: "C#", description: "A small Unity game" }));
    if (p === "/repos/tester/unity-bounce/branches") return json(route, [{ name: "main", commit: { sha: "e".repeat(40) } }, { name: "gh-pages", commit: { sha: "f".repeat(40) } }]);
    if (p === `/repos/tester/unity-bounce/git/trees/${"e".repeat(40)}`) return json(route, { truncated: false, tree: [{ path: "Assets/Scenes/Main.unity", type: "blob", size: 10 }, { path: "ProjectSettings/ProjectVersion.txt", type: "blob", size: 10 }, { path: "LICENSE", type: "blob", size: 300 }] });
    if (p === `/repos/tester/unity-bounce/git/trees/${"f".repeat(40)}`) return json(route, { truncated: false, tree: Object.entries(unityFiles()).map(([path, b]) => ({ path, type: "blob", size: b.length })) });
    if (p === "/repos/tester/gb-thing") return json(route, repo("gb-thing", { topics: ["gameboy", "homebrew"], language: "Assembly", description: "A Game Boy homebrew game" }));
    if (p === "/repos/tester/gb-thing/branches") return json(route, [{ name: "main", commit: { sha: "d".repeat(40) } }]);
    if (p === `/repos/tester/gb-thing/git/trees/${"d".repeat(40)}`) return json(route, { truncated: false, tree: [{ path: "README.md", type: "blob", size: 20 }, { path: "LICENSE", type: "blob", size: 300 }, { path: "src/main.asm", type: "blob", size: 100 }] });
    if (p === "/repos/tester/gb-thing/releases")
      return json(route, [{ tag_name: "v1.0", name: "First release", published_at: "2024-01-01T00:00:00Z", draft: false, prerelease: false, html_url: "https://github.com/tester/gb-thing/releases/tag/v1.0", body: "", assets: [{ name: "thing.gb", size: 32768, browser_download_url: "https://github.com/tester/gb-thing/releases/download/v1.0/thing.gb" }] }]);
    return json(route, { message: "Not Found" }, 404);
  });
  await page.route("https://raw.githubusercontent.com/**", (route) => {
    const p = decodeURIComponent(new globalThis.URL(route.request().url()).pathname);
    raws.push(p);
    const unity = p.match(new RegExp(`^/tester/unity-bounce/${"f".repeat(40)}/(.+)$`));
    if (unity) {
      const body = unityFiles()[unity[1]];
      return body ? file(route, body, "application/octet-stream") : route.fulfill({ status: 404, body: "", headers: { "access-control-allow-origin": "*" } });
    }
    if (p.endsWith("/LICENSE")) return file(route, MIT);
    if (p.endsWith("/README.md")) return file(route, p.includes("gb-thing") ? "# GB Thing\n\nA small Game Boy game about things." : "# Sky Hop\n\nHop between clouds and collect stars in this little browser game.\n\n![Gameplay](img/shot.png)\n\n## Controls\n\n- Arrow keys: move\n- Space: jump\n\n<script>alert(1)</script>\n");
    if (p.endsWith("/img/shot.png")) return file(route, PNG, "image/png");
    if (p.endsWith("/index.html")) return file(route, GAME_HTML.replace("Test Square", "Sky Hop"), "text/html");
    if (p.endsWith("/js/game.js")) return file(route, GAME_JS, "text/javascript");
    return route.fulfill({ status: 404, body: "", headers: { "access-control-allow-origin": "*" } });
  });
  return raws;
}

test("adds a game from a GitHub link", async ({ page }) => {
  const raws = await mockGithub(page);
  await open(page, "/add?from=github");

  // A repository without a license can be added too; licenses aren't checked or shown.
  await page.getByLabel("GitHub repository link").fill("https://github.com/tester/no-license");
  await page.getByRole("button", { name: "Check repository" }).click();
  await expect(page.getByLabel("Title")).toHaveValue("No License");
  await expect(page.getByText("License", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Download and add/ })).toBeEnabled();
  await page.getByRole("button", { name: "Start over" }).click();

  // A gh-pages build.
  await page.getByLabel("GitHub repository link").fill("github.com/tester/sky-hop");
  await page.getByRole("button", { name: "Check repository" }).click();
  await expect(page.getByLabel("Title")).toHaveValue("Sky Hop");
  await expect(page.getByLabel("Short description")).toHaveValue("A hopping game for the browser");
  await expect(page.getByLabel("Developer")).toHaveValue("tester");
  await expect(page.getByText("gh-pages · bbbbbbb")).toBeVisible();
  await expect(page.getByText(/already includes this game/)).toHaveCount(0);
  await expect(page.getByText("2 files", { exact: false })).toBeVisible(); // the .psd source file is left out
  await expect(page.getByRole("img", { name: /From the tester\/sky-hop README/ })).toBeVisible();
  expect(raws.some((r) => r.endsWith("/index.html"))).toBe(false); // nothing downloaded before confirming
  await page.getByRole("button", { name: /Download and add/ }).click();

  await expect(page.getByRole("heading", { level: 1, name: "Sky Hop" })).toBeVisible();
  expect(raws).toContain(`/tester/sky-hop/${"b".repeat(40)}/index.html`);
  expect(raws.some((r) => r.endsWith("art.psd"))).toBe(false);
  // The license was checked before adding, but game pages don't show license details.
  await expect(page.getByText(/Its license allows copying/)).toHaveCount(0);
  await expect(page.getByText("MIT License")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "License text" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "tester/sky-hop" })).toBeVisible();
  await expect(page.getByRole("cell", { name: "Space" })).toBeVisible(); // controls from the README
  // README HTML is sanitized: no script survives.
  expect(await page.locator(".gd-prose script").count()).toBe(0);
  await page.getByRole("button", { name: /Play now/ }).click();
  await waitForGame(page);
});

test("adds a GitHub game whose ROM is only in a release, from the downloaded file", async ({ page }) => {
  await mockGithub(page);
  await open(page, "/add?from=github");
  await page.getByLabel("GitHub repository link").fill("tester/gb-thing");
  await page.getByRole("button", { name: "Check repository" }).click();
  await expect(page.getByText(/GitHub doesn't let web pages download release files directly/)).toBeVisible();
  await expect(page.getByRole("link", { name: "Open release v1.0 on GitHub" })).toHaveAttribute("href", "https://github.com/tester/gb-thing/releases/tag/v1.0");
  await expect(page.getByRole("button", { name: "Add to GameDeck" })).toBeDisabled();
  await page.getByTestId("release-rom-input").setInputFiles({ name: "thing.gb", mimeType: "application/octet-stream", buffer: gbRom() });
  await page.getByRole("button", { name: "Add to GameDeck" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "GB Thing" })).toBeVisible();
  await page.getByRole("button", { name: /Play now/ }).click();
  await waitForGame(page);
});

test("adds a Unity WebGL game from a GitHub link", async ({ page }) => {
  await mockGithub(page);
  await open(page, "/add?from=github");
  await page.getByLabel("GitHub repository link").fill("https://github.com/tester/unity-bounce");
  await page.getByRole("button", { name: "Check repository" }).click();
  await expect(page.getByText("Unity WebGL game", { exact: true })).toBeVisible();
  await expect(page.getByText("gh-pages · fffffff")).toBeVisible();
  await page.getByRole("button", { name: /Download and add/ }).click();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.getByRole("button", { name: /Play now/ }).click();
  await waitForGame(page);
  await gameTitle(page).toBe(UNITY_OK);
});
