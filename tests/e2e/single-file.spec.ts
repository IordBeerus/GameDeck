/**
 * The offline edition (dist/GameDeck.html, built by `npm run single-file`), opened from disk.
 * Skipped when the file hasn't been built.
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";

const FILE = path.resolve("dist/GameDeck.html");
const URL = `file://${FILE}`;
test.skip(!existsSync(FILE), "dist/GameDeck.html not built (npm run single-file)");
test.describe.configure({ mode: "serial" });

async function open(page: Page, route = "/") {
  await page.addInitScript(() => {
    (window as unknown as { __gd: { type: string; path?: string }[] }).__gd = [];
    window.addEventListener("message", (e) => {
      const d = e.data;
      if (d && d.source === "gamedeck-game") (window as unknown as { __gd: unknown[] }).__gd.push({ type: d.type, path: d.path });
    });
  });
  await page.goto(`${URL}#${route}`);
  if (route.startsWith("/play/")) await expect(page.getByRole("toolbar", { name: "Player controls" })).toBeVisible();
  else await expect(page.getByRole("link", { name: "GameDeck store home" })).toBeVisible();
}
async function waitForGame(page: Page) {
  await page.waitForFunction(() => (window as unknown as { __gd: { type: string }[] }).__gd.some((m) => m.type === "gamedeck:loaded"), null, { timeout: 45_000 });
}

test("opens from disk without contacting any website", async ({ page }) => {
  // Requests a game makes to other sites are stopped by the file's Content-Security-Policy before
  // they leave the browser: none may complete, and every attempt must fail as blocked.
  const completed: string[] = [];
  const failures: string[] = [];
  page.on("requestfinished", (r) => {
    if (/^https?:/.test(r.url())) completed.push(r.url());
  });
  page.on("requestfailed", (r) => {
    if (/^https?:/.test(r.url())) failures.push(r.failure()?.errorText ?? "");
  });
  await open(page);
  await expect(page.getByRole("heading", { name: "Featured & recommended" })).toBeVisible();
  await page.goto(`${URL}#/play/hextris`);
  await waitForGame(page);
  await page.waitForTimeout(1000);
  expect(completed).toEqual([]);
  expect(failures.length).toBeGreaterThan(0);
  for (const f of failures) expect(f).toMatch(/csp|blocked/i);
  // Hextris includes ads and analytics; the player reports them as blocked, not as errors.
  await expect(page.getByRole("button", { name: /blocked/ })).toBeVisible();
});

test("search, wishlist and library from the store", async ({ page }) => {
  await open(page);
  await page.getByRole("combobox", { name: "Search the store" }).fill("thwa");
  await page.getByRole("option", { name: /Thwaite/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Thwaite" })).toBeVisible();
  await expect(page.getByText("License", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Source" })).toBeVisible();
  await page.getByRole("button", { name: "Add to Wishlist" }).click();
  await expect(page.getByText("Added Thwaite to your wishlist")).toBeVisible();
  await expect(page.getByRole("link", { name: "Wishlist, 1 games" })).toBeVisible();
  await page.getByRole("button", { name: "Add to Library" }).click();
  await expect(page.getByText("Added Thwaite to your library")).toBeVisible();
  await page.goto(`${URL}#/wishlist`);
  await expect(page.getByRole("link", { name: "Thwaite", exact: true })).toBeVisible();
  await page.goto(`${URL}#/library`);
  await expect(page.getByRole("button", { name: /Thwaite/ })).toBeVisible();
});

test("plays an HTML5 game, records play time and keeps its save", async ({ page }) => {
  await open(page, "/game/2048");
  await page.getByRole("button", { name: /Play now/ }).click();
  await expect(page.getByRole("toolbar", { name: "Player controls" })).toBeVisible();
  await waitForGame(page);
  const frame = page.locator('iframe[title="2048 (game)"]');
  await frame.click();
  for (const k of ["ArrowLeft", "ArrowUp", "ArrowRight", "ArrowDown", "ArrowLeft", "ArrowUp"]) await page.keyboard.press(k);
  await page.waitForTimeout(6500);
  await expect(page.getByText(/Session 0:0[5-9]|Session 0:1/)).toBeVisible();
  await page.getByRole("button", { name: /Exit/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "2048" })).toBeVisible();
  // The game's own localStorage (its board and best score) is saved by GameDeck for it.
  const save = await page.evaluate(() => localStorage.getItem("gamedeck.offline.save.2048"));
  expect(save).toContain("gameState");
  await page.goto(`${URL}#/library?game=2048`);
  await expect(page.getByText("Sessions", { exact: true })).toBeVisible();
  await expect(page.getByText(/This game has saved progress/)).toBeVisible();
});

test("plays NES and Game Boy Color games in the built-in emulators", async ({ page }) => {
  for (const slug of ["thwaite", "flooder"]) {
    await open(page, `/play/${slug}`);
    await waitForGame(page);
    await expect(page.getByText("couldn't start")).toHaveCount(0);
    await page.getByRole("button", { name: "Controls", exact: true }).click();
    await expect(page.getByRole("dialog")).toContainText("Start");
    await page.keyboard.press("Escape");
  }
});

test("explains games that can't be played here", async ({ page }) => {
  await open(page, "/game/roborun");
  await expect(page.getByText(/only runs on PAL\/Dendy consoles/).first()).toBeVisible();
  await expect(page.getByText("Not playable here").first()).toBeVisible();
  await open(page, "/game/tobu-tobu-girl");
  await expect(page.getByText(/No ROM/i).first()).toBeVisible();
});

test("reviews, profile, queue and settings", async ({ page }) => {
  await open(page, "/game/breakout");
  await page.getByRole("button", { name: "Yes", exact: true }).click();
  await page.getByLabel("Review (optional)").fill("Classic brick breaking.");
  await page.getByRole("button", { name: "Save review" }).click();
  await expect(page.getByText("Recommended", { exact: true })).toBeVisible();
  await page.goto(`${URL}#/profile?section=reviews`);
  await expect(page.getByText("Classic brick breaking.")).toBeVisible();

  await page.goto(`${URL}#/queue`);
  await expect(page.getByText(/^1 of \d+/)).toBeVisible();
  await page.getByRole("button", { name: /^Next/ }).click();
  await expect(page.getByText(/^2 of \d+/)).toBeVisible();

  await page.goto(`${URL}#/settings`);
  await page.getByRole("radio", { name: "Midnight" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "midnight");
});

test("exports, deletes and imports all data", async ({ page }, testInfo) => {
  await open(page, "/game/hexgl");
  await page.getByRole("button", { name: "Add to Library" }).click();
  await page.goto(`${URL}#/settings`);
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Export data" }).click()]);
  const file = testInfo.outputPath("export.json");
  await download.saveAs(file);
  expect(JSON.parse(readFileSync(file, "utf8")).state.library).toHaveProperty("hexgl");

  await page.getByRole("button", { name: "Delete all data" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete everything" }).click();
  await page.goto(`${URL}#/library`);
  await expect(page.getByText("Your library is empty")).toBeVisible();

  await page.goto(`${URL}#/settings`);
  await page.locator('input[type="file"]').setInputFiles(file);
  await page.getByRole("dialog").getByRole("button", { name: "Import" }).click();
  await expect(page.getByText("Data imported")).toBeVisible();
  await page.goto(`${URL}#/library`);
  await expect(page.getByRole("button", { name: /HexGL/ })).toBeVisible();
});
