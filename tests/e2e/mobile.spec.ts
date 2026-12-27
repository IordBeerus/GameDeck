import { expect, test } from "@playwright/test";
import { visit } from "./helpers";

test("store, navigation drawer and game pages work on a phone", async ({ page }) => {
  await visit(page, "/");
  await expect(page.getByRole("heading", { name: "Featured & Recommended" })).toBeVisible();
  await page.getByRole("button", { name: "Open menu" }).click();
  const drawer = page.getByRole("dialog", { name: "Menu" });
  await expect(drawer).toBeVisible();
  await drawer.getByRole("link", { name: "Retro Arcade" }).click();
  await expect(page).toHaveURL(/\/store\/retro/);
  await visit(page, "/game/thwaite");
  await expect(page.getByRole("link", { name: "Play in Browser" })).toBeVisible();
  await page.getByRole("link", { name: "Play in Browser" }).click();
  await expect(page.getByRole("button", { name: "Toggle on-screen controller" })).toBeVisible();
});
