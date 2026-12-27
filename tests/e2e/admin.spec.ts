import { expect, test } from "@playwright/test";
import { signInAdmin, visit } from "./helpers";

test("administrators review games, licenses and sync jobs", async ({ page }) => {
  await signInAdmin(page);
  await visit(page, "/admin");
  await expect(page.getByRole("heading", { name: "Platform overview" })).toBeVisible();
  await visit(page, "/admin/review?status=approved");
  await page.getByRole("link", { name: "HexGL" }).click();
  await expect(page.getByRole("heading", { name: "Publishing checklist" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "License review" })).toBeVisible();
  await expect(page.getByText("permits hosting", { exact: true })).toBeVisible();
  await visit(page, "/admin/jobs");
  await expect(page.getByRole("heading", { name: "Catalog synchronization" })).toBeVisible();
});

test("non-admins can't open the dashboard", async ({ page }) => {
  await visit(page, "/admin");
  await expect(page).toHaveURL(/\/login/);
});
