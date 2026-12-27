import { expect, test } from "@playwright/test";
import { register, unique, visit } from "./helpers";

test("players submit games from GitHub for review", async ({ page }) => {
  await visit(page, "/submit");
  await expect(page.getByText(/to submit a game/)).toBeVisible();

  await register(page, "submitter");
  await visit(page, "/submit");
  await expect(page.getByText("Nothing submitted yet")).toBeVisible();

  // A game that's already published links to its page instead of being submitted again.
  await page.getByLabel("GitHub repository").fill("https://github.com/gabrielecirulli/2048");
  await page.getByRole("button", { name: "Submit game" }).click();
  await expect(page.getByText("2048 is already on GameDeck.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Open 2048" })).toHaveAttribute("href", "/game/2048");

  // Something that isn't a repository is explained.
  await page.getByLabel("GitHub repository").fill("not a repository");
  await page.getByRole("button", { name: "Submit game" }).click();
  await expect(page.getByText(/Enter a GitHub repository link/)).toBeVisible();

  // A new repository is queued for the automatic checks and listed with its progress.
  const repo = `e2e-owner/${unique("game").toLowerCase()}`;
  await page.getByLabel("GitHub repository").fill(repo);
  await page.getByLabel("Note for the reviewers (optional)").fill("A small puzzle game.");
  await page.getByRole("button", { name: "Submit game" }).click();
  await expect(page.getByText(/GameDeck will check the repository's license/)).toBeVisible();
  const row = page.getByRole("listitem").filter({ hasText: repo });
  await expect(row).toBeVisible();
  await expect(row).toContainText(/Waiting to be checked|Checking|Couldn't check/);

  // Submitting it again doesn't create a second entry.
  await page.getByLabel("GitHub repository").fill(repo);
  await page.getByRole("button", { name: "Submit game" }).click();
  await expect(page.getByText(/You've already submitted this repository/)).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: repo })).toHaveCount(1);
});
