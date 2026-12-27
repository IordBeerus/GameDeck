import { expect, test } from "@playwright/test";
import { visit } from "./helpers";

test.describe("Store", () => {
  test("home shows the featured carousel and real catalog shelves", async ({ page }) => {
    await visit(page, "/");
    await expect(page.getByRole("heading", { name: "Featured & Recommended" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Retro Arcade" })).toBeVisible();
    // honest empty states instead of invented numbers
    await expect(page.getByText("Ratings come only from GameDeck players.").or(page.getByRole("heading", { name: "Top rated by players" }))).toBeVisible();
    // main navigation with active indicator
    await expect(page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Store" })).toHaveAttribute("aria-current", "page");
  });

  test("hover preview shows screenshots and tags", async ({ page }) => {
    await visit(page, "/store/browse?platform=nes");
    await page.locator("a", { hasText: "Thwaite" }).first().hover();
    await expect(page.getByRole("tooltip")).toContainText("Thwaite");
  });

  test("global search suggests games and supports keyboard navigation", async ({ page }) => {
    await visit(page, "/");
    const box = page.getByRole("combobox", { name: "Search" }).first();
    await box.fill("hex");
    const list = page.getByRole("listbox");
    await expect(list.getByRole("option", { name: /HexGL/ })).toBeVisible();
    await box.press("ArrowDown");
    await box.press("Enter");
    await expect(page).toHaveURL(/\/game\/(hexgl|hextris)/);
  });

  test("search results page with filters and sorting", async ({ page }) => {
    await visit(page, "/search?q=game");
    await expect(page.getByText(/results? match your search/)).toBeVisible();
    await visit(page, "/store/browse");
    await page.locator("aside[aria-label='Filters'] a:visible", { hasText: "NES homebrew" }).first().click();
    await expect(page).toHaveURL(/platform=nes/);
    const rows = page.getByRole("region", { name: "Results" }).locator("a[href^='/game/']");
    await expect(rows.first()).toBeVisible();
    await expect(page.getByRole("region", { name: "Results" })).not.toContainText("HexGL");
    await page.getByLabel("Sort by").selectOption("title");
    await expect(page).toHaveURL(/sort=title/);
  });

  test("game page shows artwork, metadata, source and attribution", async ({ page }) => {
    await visit(page, "/game/concentration-room");
    await expect(page.getByRole("heading", { level: 1, name: "Concentration Room" })).toBeVisible();
    await expect(page.getByRole("link", { name: "pinobatch/croom-nes" }).first()).toHaveAttribute("href", "https://github.com/pinobatch/croom-nes");
    await expect(page.getByRole("heading", { name: /Source & attribution/ })).toBeVisible();
    await expect(page.getByRole("link", { name: "Source code" })).toHaveAttribute("href", "https://github.com/pinobatch/croom-nes");
    // License details aren't shown on game pages.
    await expect(page.getByRole("heading", { name: /License/ })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Full license text" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Play in Browser" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Supported controls" })).toBeVisible();
    await expect(page.getByText("No user reviews").first()).toBeVisible();
  });

  test("games without a browser build are clearly labeled", async ({ page }) => {
    await visit(page, "/game/tobu-tobu-girl");
    await expect(page.getByText("Browser play unavailable")).toBeVisible();
    await expect(page.getByRole("link", { name: "Play in Browser" })).toHaveCount(0);
  });
});
