import { expect, type Page } from "@playwright/test";

/** Waits until React has hydrated the page so clicks reach event handlers. */
export async function hydrated(page: Page) {
  await page.waitForFunction(() => document.documentElement.dataset.hydrated === "1", null, { timeout: 60_000 });
}

/** Navigate and wait for hydration. */
export async function visit(page: Page, url: string) {
  await page.goto(url);
  await hydrated(page);
}

export const unique = (prefix: string) => `${prefix}_${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`.slice(0, 24);

export async function register(page: Page, prefix = "player") {
  const username = unique(prefix).toLowerCase();
  const email = `${username}@e2e.test`;
  const password = "correct-horse-battery";
  await visit(page, "/register");
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Username").fill(username);
  await page.getByLabel("Display name").fill(username.replace(/_/g, " "));
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByLabel("Confirm password").fill(password);
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Create account" }).click();
  await page.waitForURL(/\/library/);
  return { username, email, password };
}

export async function signIn(page: Page, email: string, password: string) {
  await visit(page, "/login");
  await page.getByLabel("Sign in with email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"));
}

/** Signs in as the ADMIN_EMAIL account (admin@gamedeck.local by default), creating it on first use. */
export async function signInAdmin(page: Page) {
  const email = process.env.ADMIN_EMAIL ?? "admin@gamedeck.local";
  const password = process.env.E2E_ADMIN_PASSWORD ?? "gamedeck-admin-pass";
  await visit(page, "/login");
  await page.getByLabel("Sign in with email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  const outcome = await Promise.race([
    page.locator("#login-error").waitFor({ timeout: 15_000 }).then(() => "error" as const),
    page.waitForURL((url) => !url.pathname.startsWith("/login"), { timeout: 15_000 }).then(() => "ok" as const),
  ]);
  if (outcome === "error") {
    await visit(page, "/register");
    await page.getByLabel("Email address").fill(email);
    await page.getByLabel("Username").fill("gd_admin");
    await page.getByLabel("Password", { exact: true }).fill(password);
    await page.getByLabel("Confirm password").fill(password);
    await page.getByRole("checkbox").check();
    await page.getByRole("button", { name: "Create account" }).click();
    await page.waitForURL(/\/library/);
  }
}

export async function waitForPlayer(page: Page) {
  await expect(page.getByText(/Session \d+:\d+/)).toBeVisible({ timeout: 45_000 });
}
