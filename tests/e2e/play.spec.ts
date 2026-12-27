import { expect, test } from "@playwright/test";
import { visit, waitForPlayer } from "./helpers";

test.describe("Browser game player", () => {
  test("launches an HTML5 game in an isolated origin and returns to the platform", async ({ page }) => {
    await visit(page, "/game/2048");
    await page.getByRole("link", { name: "Play in Browser" }).click();
    await expect(page).toHaveURL(/\/play\/2048/);
    const iframe = page.locator("iframe[title='2048 game']");
    await expect(iframe).toHaveAttribute("src", /^http:\/\/2048\.localhost:4100\//);
    await expect(iframe).toHaveAttribute("sandbox", /allow-scripts/);
    await waitForPlayer(page);
    const frame = page.frameLocator("iframe[title='2048 game']");
    await expect(frame.locator(".game-container")).toBeVisible();
    await page.getByRole("button", { name: "Show controls" }).click();
    await expect(page.getByRole("dialog", { name: "Controls" })).toContainText("Arrow keys");
    await page.getByRole("button", { name: /Exit 2048/ }).click();
    await expect(page).toHaveURL(/\/game\/2048$/);
  });

  test("runs an NES homebrew ROM in the built-in emulator", async ({ page }) => {
    await visit(page, "/play/thwaite");
    await waitForPlayer(page);
    const frame = page.frameLocator("iframe[title='Thwaite game']");
    await frame.locator("#start").click();
    await expect(frame.locator("#screen canvas")).toBeVisible();
    await expect(page.getByRole("slider", { name: "Game volume" })).toBeVisible();
  });

  test("runs a Game Boy Color homebrew ROM", async ({ page }) => {
    await visit(page, "/play/flooder");
    await waitForPlayer(page);
    const frame = page.frameLocator("iframe[title='Flooder game']");
    await frame.locator("#start").click();
    await expect(frame.locator("#gb-canvas")).toBeVisible();
    await expect(frame.locator("#error")).toBeHidden();
  });

  test("explains when a game can't be played", async ({ page }) => {
    await visit(page, "/play/tobu-tobu-girl");
    await expect(page.getByRole("heading", { name: /can't be played in the browser/ })).toBeVisible();
  });
});
