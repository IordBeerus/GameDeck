import { expect, test } from "@playwright/test";
import { register, signIn, visit, waitForPlayer } from "./helpers";

test.describe("Accounts, library, wishlist and play history", () => {
  test("a new player builds a library, wishlist and play history", async ({ page }) => {
    const user = await register(page, "lib");
    await expect(page.getByRole("heading", { name: "Your library is empty" })).toBeVisible();

    await visit(page, "/game/hextris");
    await page.getByRole("button", { name: "Add to Library" }).click();
    await expect(page.getByText("Added to your library")).toBeVisible();
    await expect(page.getByRole("button", { name: "In Library" })).toBeVisible();
    await page.getByRole("button", { name: "Add to Wishlist" }).first().click();
    await expect(page.getByText("Added to your wishlist")).toBeVisible();
    await expect(page.getByRole("button", { name: "On Wishlist" })).toBeVisible();

    await visit(page, "/wishlist");
    await expect(page.getByRole("link", { name: "Hextris" }).first()).toBeVisible();

    await visit(page, "/library");
    await expect(page.getByRole("link", { name: /Hextris in your library/ }).first()).toBeVisible();

    // play for a few seconds, then exit — the session lands in play history
    await visit(page, "/play/hextris");
    await waitForPlayer(page);
    await page.waitForTimeout(4000);
    await page.getByRole("button", { name: /Exit Hextris/ }).click();
    await page.waitForURL(/\/game\/hextris/);
    await visit(page, "/library/game/hextris");
    await expect(page.getByRole("heading", { name: "Activity" })).toBeVisible();
    await expect(page.getByText(/\d+ min/).first()).toBeVisible();

    // settings persist across sessions
    await visit(page, "/settings?tab=appearance");
    // The theme changes at once; wait until the server has saved it before reloading.
    const saved = page.waitForResponse((r) => r.url().endsWith("/api/settings") && r.request().method() === "PATCH");
    await page.getByRole("radio", { name: "Midnight" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "midnight");
    expect((await saved).ok()).toBe(true);
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "midnight");

    // sign out and back in: data is still there
    await page.getByRole("button", { name: "Account menu" }).click();
    await page.getByRole("menuitem", { name: "Sign out" }).click();
    await expect(page.getByRole("link", { name: "Sign in" }).first()).toBeVisible();
    await signIn(page, user.email, user.password);
    await visit(page, "/library");
    await expect(page.getByRole("link", { name: /Hextris in your library/ }).first()).toBeVisible();
  });

  test("guests can play but are asked to sign in for their library", async ({ page }) => {
    await visit(page, "/library");
    await expect(page.getByRole("heading", { name: "Sign in to see your library" })).toBeVisible();
    await visit(page, "/play/javascript-snakes");
    await waitForPlayer(page);
    await expect(page.getByText("sign in to save playtime")).toBeVisible();
  });
});
