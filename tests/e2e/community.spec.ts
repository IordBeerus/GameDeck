import { expect, test } from "@playwright/test";
import { register, signInAdmin, visit } from "./helpers";

test.describe("Community", () => {
  test("players review, discuss, vote and report; moderators see reports", async ({ browser }) => {
    const a = await browser.newPage();
    await register(a, "rev");
    const reviewText = `Classic brick-breaking fun with tight paddle controls (${Date.now()}).`;
    await visit(a, "/game/breakout");
    await a.getByLabel("Review text").fill(reviewText);
    await a.getByRole("button", { name: "Yes" }).first().click();
    await a.getByRole("button", { name: "Post review" }).click();
    await expect(a.getByText("You reviewed this game")).toBeVisible();

    await visit(a, "/community/discussions/new?game=breakout");
    const title = `Best level? ${Date.now()}`;
    await a.getByLabel("Title").fill(title);
    await a.getByLabel("Post").fill("Which level gave you the most trouble?");
    await a.getByRole("button", { name: "Post discussion" }).click();
    await expect(a.getByRole("heading", { name: title })).toBeVisible();
    const threadUrl = a.url();

    const b = await browser.newPage();
    await register(b, "rep");
    await visit(b, threadUrl);
    await b.getByLabel("Add a reply").fill("Level 4 for sure!");
    await b.getByRole("button", { name: "Post reply" }).click();
    // The form clears once the server has saved the reply; then it shows up as a post in the thread.
    await expect(b.getByLabel("Add a reply")).toHaveValue("");
    await expect(b.locator("article", { hasText: "Level 4 for sure!" })).toBeVisible();

    await visit(b, "/game/breakout#reviews");
    const review = b.locator("article", { hasText: reviewText });
    await review.getByRole("button", { name: "Yes" }).click();
    await expect(review.getByText("1 person found this helpful")).toBeVisible();
    await review.getByRole("button", { name: /Report this review/ }).click();
    await b.getByRole("radio", { name: "Spam or advertising" }).check();
    await b.getByRole("button", { name: "Submit report" }).click();
    await expect(b.getByText(/a moderator will take a look|already reported/)).toBeVisible();

    await visit(a, "/notifications");
    await expect(a.getByText(/replied to/).first()).toBeVisible();

    const admin = await browser.newPage();
    await signInAdmin(admin);
    await visit(admin, "/admin/reports");
    await expect(admin.getByText(reviewText).first()).toBeVisible();
  });

  test("community pages show genuine content or empty states", async ({ page }) => {
    await visit(page, "/community");
    await expect(page.getByRole("heading", { name: "Community Activity" })).toBeVisible();
    await visit(page, "/community/screenshots");
    await expect(page.getByRole("heading", { name: "Community screenshots" })).toBeVisible();
  });
});
