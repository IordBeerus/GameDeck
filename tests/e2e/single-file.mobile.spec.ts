/** The offline edition on a phone. Skipped when dist/GameDeck.html hasn't been built. */
import { existsSync } from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";

const FILE = path.resolve("dist/GameDeck.html");
const URL = `file://${FILE}`;
test.skip(!existsSync(FILE), "dist/GameDeck.html not built (npm run single-file)");

test("menu drawer, game page and touch controller on a phone", async ({ page }) => {
  await page.goto(`${URL}#/`);
  await page.getByRole("button", { name: "Open menu" }).click();
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Retro games" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Retro games" })).toBeVisible();
  await page.getByRole("link", { name: "Thwaite", exact: true }).first().click();
  await expect(page.getByRole("heading", { level: 1, name: "Thwaite" })).toBeVisible();
  await page.getByRole("button", { name: /Play now/ }).click();
  // Touch screens get the on-screen controller by default.
  await expect(page.getByRole("button", { name: "On-screen controller" })).toHaveAttribute("aria-pressed", "true");
});
