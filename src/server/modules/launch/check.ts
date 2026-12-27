import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { and, eq } from "drizzle-orm";
import type { Browser } from "playwright-core";
import { db, schema } from "@/server/db";
import { capturesDir, env, gameOrigin } from "@/server/env";
import { invalidateCatalog } from "@/server/modules/catalog/cache";
import { entryPath } from "./adapters";

type Log = (line: string, progress?: number) => Promise<void> | void;

export class NoBrowserError extends Error {}

export async function launchHeadless(): Promise<Browser> {
  const { chromium } = await import("playwright-core");
  const executablePath = env.chromePath ?? undefined;
  try {
    return await chromium.launch({
      executablePath,
      headless: true,
      args: ["--autoplay-policy=no-user-gesture-required", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--mute-audio"],
    });
  } catch (err) {
    throw new NoBrowserError(
      `No headless browser is available (${(err as Error).message.split("\n")[0]}). Install one with "npx playwright install chromium" or set CHROME_EXECUTABLE_PATH.`,
    );
  }
}

/** Node's resolver does not map *.localhost to loopback (browsers do), so health-check via 127.0.0.1. */
export function healthUrl(origin: string) {
  const u = new URL(origin);
  if (u.hostname === "localhost" || u.hostname.endsWith(".localhost")) u.hostname = "127.0.0.1";
  return `${u.origin}/__gamedeck/health`;
}

async function gameIsReachable(url: string) {
  try {
    const res = await fetch(healthUrl(url), { signal: AbortSignal.timeout(4000) });
    return res.ok;
  } catch {
    return false;
  }
}

export type LaunchCheck = { status: "ok" | "failed"; checks: { name: string; ok: boolean; detail: string }[]; warnings: string[] };

/** Static + headless-browser smoke test of a game's installed build. */
export async function checkLaunch(gameId: string, log: Log = () => {}): Promise<LaunchCheck> {
  const g = await db.query.game.findFirst({ where: eq(schema.game.id, gameId) });
  if (!g) throw new Error("Game not found");
  const checks: LaunchCheck["checks"] = [];
  const warnings: string[] = [];

  const record = async (status: "ok" | "failed", error: string | null) => {
    await db.update(schema.game).set({ launchStatus: status, launchCheckedAt: new Date(), launchError: error }).where(eq(schema.game.id, gameId));
    invalidateCatalog();
  };

  if (g.adapter === "none" || !g.launchConfig) {
    await db.update(schema.game).set({ launchStatus: "unsupported", launchCheckedAt: new Date() }).where(eq(schema.game.id, gameId));
    return { status: "failed", checks: [{ name: "Adapter", ok: false, detail: "No compatible browser build" }], warnings };
  }

  const version = g.currentVersionId ? await db.query.gameVersion.findFirst({ where: eq(schema.gameVersion.id, g.currentVersionId) }) : null;
  checks.push({ name: "Build installed", ok: !!version && version.buildStatus === "installed", detail: version ? `${version.version} (${version.buildStatus})` : "No installed version" });
  if (!version?.buildDir) {
    await record("failed", "No installed build. Run “Install build” first.");
    return { status: "failed", checks, warnings };
  }
  const entry = path.join(version.buildDir, g.launchConfig.type === "html5" ? g.launchConfig.entry : "index.html");
  const entryOk = !!(await fs.stat(entry).catch(() => null));
  checks.push({ name: "Entry file", ok: entryOk, detail: path.relative(version.buildDir, entry) });
  if (version.error) warnings.push(version.error);
  if (!entryOk) {
    await record("failed", "Entry file missing from installed build.");
    return { status: "failed", checks, warnings };
  }

  const origin = gameOrigin(g.slug);
  if (!(await gameIsReachable(origin))) {
    checks.push({ name: "Game host", ok: false, detail: `${origin} is not reachable — start it with "npm run game-host".` });
    await record("ok", null);
    warnings.push("Browser smoke test skipped because the game host is not running; static checks passed.");
    return { status: "ok", checks, warnings };
  }
  checks.push({ name: "Game host", ok: true, detail: origin });

  let browser: Browser | null = null;
  try {
    browser = await launchHeadless();
  } catch (err) {
    warnings.push((err as Error).message);
    await record("ok", null);
    return { status: "ok", checks, warnings };
  }

  try {
    const url = `${origin}/${entryPath(g.launchConfig)}`;
    await log(`Opening ${url} in headless Chrome`);
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    const pageErrors: string[] = [];
    const failed: string[] = [];
    page.on("pageerror", (e) => pageErrors.push(e.message));
    page.on("requestfailed", (r) => failed.push(r.url()));
    page.on("response", (r) => {
      if (r.status() >= 400 && r.url().startsWith(origin)) failed.push(`${r.status()} ${r.url()}`);
    });
    const res = await page.goto(url, { waitUntil: "load", timeout: 45_000 });
    checks.push({ name: "Page load", ok: !!res && res.ok(), detail: `HTTP ${res?.status() ?? "no response"}` });
    if (g.kind === "retro") {
      await page.click("#start", { timeout: 5000 }).catch(() => {});
    }
    // Unity loads and unpacks its engine and data first.
    await page.waitForTimeout(g.kind === "retro" ? 3500 : g.adapter === "unity-webgl" ? 12000 : 4000);
    const rendered = await page.evaluate(() => {
      const canvases = Array.from(document.querySelectorAll("canvas")).filter((c) => c.width > 32 && c.height > 32);
      const text = (document.body?.innerText ?? "").trim().length;
      const imgs = Array.from(document.images).filter((i) => i.complete && i.naturalWidth > 16).length;
      const err = document.getElementById("error");
      return { canvases: canvases.length, text, imgs, emulatorError: err && !err.hidden ? err.textContent : null };
    });
    const visible = rendered.canvases > 0 || rendered.text > 20 || rendered.imgs > 0;
    checks.push({ name: "Renders content", ok: visible && !rendered.emulatorError, detail: rendered.emulatorError ?? `${rendered.canvases} canvas, ${rendered.imgs} images, ${rendered.text} chars of text` });
    if (pageErrors.length) warnings.push(`${pageErrors.length} script error(s): ${pageErrors.slice(0, 3).join(" | ")}`);
    if (failed.length) warnings.push(`${failed.length} failed request(s): ${failed.slice(0, 4).join(" | ")}`);
    const ok = !!res?.ok() && visible && !rendered.emulatorError;
    await record(ok ? "ok" : "failed", ok ? null : (rendered.emulatorError ?? "The game did not render anything in a headless browser."));
    return { status: ok ? "ok" : "failed", checks, warnings };
  } finally {
    await browser.close();
  }
}

/** Capture store screenshots by running the hosted build in headless Chrome. */
export async function captureScreenshots(gameId: string, log: Log = () => {}, count = 3) {
  const g = await db.query.game.findFirst({ where: eq(schema.game.id, gameId), with: { repository: true } });
  if (!g) throw new Error("Game not found");
  if (!g.currentVersionId) throw new Error("No installed build to capture.");
  const origin = gameOrigin(g.slug);
  if (!(await gameIsReachable(origin))) throw new Error(`Game host ${origin} is not reachable.`);
  const browser = await launchHeadless();
  const dir = path.join(capturesDir(), gameId);
  await fs.mkdir(dir, { recursive: true });
  const saved: string[] = [];
  try {
    const isRetro = g.kind === "retro";
    const page = await browser.newPage({ viewport: isRetro ? { width: 960, height: 720 } : { width: 1280, height: 720 } });
    await page.goto(`${origin}/${entryPath(g.launchConfig)}`, { waitUntil: "load", timeout: 45_000 });
    if (isRetro) await page.click("#start", { timeout: 5000 }).catch(() => {});
    const seen = new Set<string>();
    const schedule = g.adapter === "unity-webgl" ? [12000, 5000, 6000, 8000] : [2500, 4000, 6000, 8000];
    for (let i = 0; i < schedule.length && saved.length < count; i++) {
      await page.waitForTimeout(schedule[i]);
      if (i === 1) {
        // Nudge past title screens: press Enter / click like a player would.
        await page.keyboard.press("Enter").catch(() => {});
        if (!isRetro) await page.mouse.click(640, 360).catch(() => {});
      }
      const buf = isRetro && (await page.$("canvas")) ? await (await page.$("canvas"))!.screenshot() : await page.screenshot({ type: "png" });
      const hash = createHash("sha1").update(buf).digest("hex");
      if (seen.has(hash) || buf.length < 3000) continue;
      seen.add(hash);
      const file = `${Date.now()}-${saved.length}.png`;
      await fs.writeFile(path.join(dir, file), buf);
      saved.push(file);
      await log(`Captured screenshot ${saved.length}`);
    }
  } finally {
    await browser.close();
  }
  if (saved.length) {
    await db.delete(schema.gameAsset).where(and(eq(schema.gameAsset.gameId, gameId), eq(schema.gameAsset.origin, "capture")));
    await db.insert(schema.gameAsset).values(
      saved.map((file, i) => ({
        gameId,
        kind: "screenshot" as const,
        url: `/media/captures/${gameId}/${file}`,
        attribution: `Captured by GameDeck from the hosted build of ${g.repository.fullName}`,
        license: g.repository.licenseSpdx,
        position: 100 + i,
        origin: "capture",
      })),
    );
    invalidateCatalog();
    // Remove files from earlier captures that are no longer referenced.
    const keep = new Set(saved);
    for (const file of await fs.readdir(dir).catch(() => [] as string[])) {
      if (!keep.has(file)) await fs.rm(path.join(dir, file), { force: true });
    }
  }
  return { saved: saved.length };
}
