/**
 * Service-level integration test against a real PostgreSQL database (DATABASE_URL_TEST).
 * Covers the platform's core flows end to end: ingest → review → publish → browse → library →
 * play sessions → reviews → discussions → friends & messages → recommendations.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { eq, sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db, pool, schema } from "@/server/db";
import { ingestSnapshot, type Curation } from "@/server/modules/catalog/ingest";
import { invalidateCatalog } from "@/server/modules/catalog/cache";
import { getStoreShelves, listGames, suggest } from "@/server/modules/catalog/queries";
import type { RepoSnapshot } from "@/server/modules/github/snapshot";
import { addToLibrary, addToWishlist, getLibrary, getWishlist } from "@/server/modules/library";
import { endSession, heartbeat, startSession } from "@/server/modules/play";
import { createDiscussion, listReviews, replyToDiscussion, upsertReview, voteReview } from "@/server/modules/community";
import { listFriends, respondToRequest, sendFriendRequest, sendMessage, thread } from "@/server/modules/social";
import { recommend } from "@/server/modules/recommendations";
import { publishReadiness, setGameStatus } from "@/server/modules/admin";
import { unpackUnityBuild } from "@/server/modules/launch/install";
import { createSubmission, listSubmissions, parseRepoInput, processSubmission, SUBMISSIONS_PER_DAY } from "@/server/modules/submissions";

const run = process.env.DATABASE_URL_TEST ? describe : describe.skip;

const snapshot = JSON.parse(fs.readFileSync(path.join(process.cwd(), "seed/catalog-snapshot.json"), "utf8")) as { repos: RepoSnapshot[] };
const curated = JSON.parse(fs.readFileSync(path.join(process.cwd(), "seed/approved-games.json"), "utf8")).games as Curation[];
const snap = (name: string) => snapshot.repos.find((r) => r.fullName === name)!;
const cur = (name: string) => curated.find((c) => c.repo === name)!;

async function makeUser(username: string) {
  const [u] = await db.insert(schema.user).values({ id: crypto.randomUUID(), name: username.toUpperCase(), email: `${username}@test.local`, username }).returning();
  return u;
}

run("GameDeck platform (integration)", () => {
  let gameId = "";
  let retroId = "";

  beforeAll(async () => {
    await pool.query("DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public; DROP SCHEMA IF EXISTS drizzle CASCADE;");
    await migrate(db, { migrationsFolder: "./drizzle" });
  });
  afterAll(async () => {
    await pool.end();
  });

  it("ingests a discovered repository into the review queue, not the store", async () => {
    const r = await ingestSnapshot(snap("gabrielecirulli/2048"), { enqueueInstall: false });
    gameId = r.gameId;
    expect(r.created).toBe(true);
    expect(r.status).toBe("pending_review");
    expect(r.classification.adapter).toBe("html5-static");
    invalidateCatalog();
    expect((await listGames()).total).toBe(0); // unpublished games are hidden
    const g = await db.query.game.findFirst({ where: eq(schema.game.id, gameId), with: { repository: true } });
    expect(g!.repository.licenseSpdx).toBe("MIT");
    expect(g!.attribution).toMatch(/gabrielecirulli/);
  });

  it("enforces publishing requirements before approval", async () => {
    const admin = await makeUser("admin_user");
    await expect(setGameStatus(admin, gameId, "approved")).rejects.toThrow(/Publishing requirements/);
    const g = await db.query.game.findFirst({ where: eq(schema.game.id, gameId), with: { repository: true } });
    const missing = publishReadiness(g!, g!.repository).filter((i) => !i.ok).map((i) => i.key);
    expect(missing).toEqual(["build"]);
    // simulate an installed, tested build
    const [v] = await db.select().from(schema.gameVersion).where(eq(schema.gameVersion.gameId, gameId));
    await db.update(schema.gameVersion).set({ buildStatus: "installed", buildDir: "/tmp/x" }).where(eq(schema.gameVersion.id, v.id));
    await db.update(schema.game).set({ currentVersionId: v.id, launchStatus: "ok" }).where(eq(schema.game.id, gameId));
    await setGameStatus(admin, gameId, "approved");
    invalidateCatalog();
    expect((await listGames()).total).toBe(1);
  });

  it("publishes curated retro homebrew and marks unplayable games honestly", async () => {
    const r = await ingestSnapshot(snap("pinobatch/croom-nes"), { curation: cur("pinobatch/croom-nes"), enqueueInstall: false });
    retroId = r.gameId;
    expect(r.classification).toMatchObject({ kind: "retro", platform: "nes", adapter: "nes-jsnes" });
    const none = await ingestSnapshot(snap("SimonLarsen/tobutobugirl"), { curation: cur("SimonLarsen/tobutobugirl"), enqueueInstall: false });
    const g = await db.query.game.findFirst({ where: eq(schema.game.id, none.gameId) });
    expect(g!.adapter).toBe("none");
    expect(g!.launchStatus).toBe("unsupported");
    invalidateCatalog();
    const retro = await listGames({ platform: "retro" });
    expect(retro.items.map((i) => i.title)).toEqual(expect.arrayContaining(["Concentration Room", "Tobu Tobu Girl"]));
    expect(retro.items.find((i) => i.title === "Tobu Tobu Girl")!.playable).toBe(false);
  });

  it("doesn't hold games back because of their license", async () => {
    // Breakout's LICENSE says its sound effects are CC BY-ND. The license is recorded, but it doesn't keep a playable game out of review.
    const discovered = await ingestSnapshot(snap("jakesgordon/javascript-breakout"), { enqueueInstall: false });
    expect(discovered.status).toBe("pending_review");
    const repo = await db.query.repository.findFirst({ where: eq(schema.repository.fullName, "jakesgordon/javascript-breakout") });
    expect(repo!.licenseSpdx).toBeTruthy();

    const curatedRun = await ingestSnapshot(snap("jakesgordon/javascript-breakout"), { curation: cur("jakesgordon/javascript-breakout"), enqueueInstall: false });
    expect(curatedRun.status).toBe("approved");

    // A changed license text no longer sends a published game back to review.
    const changed = { ...snap("jakesgordon/javascript-breakout"), licenseText: `${snap("jakesgordon/javascript-breakout").licenseText}\nLevel art is for non-commercial use only.` };
    const rechecked = await ingestSnapshot(changed, { enqueueInstall: false });
    expect(rechecked.status).toBe("approved");
    const g = await db.query.game.findFirst({ where: eq(schema.game.id, rechecked.gameId) });
    expect(g!.attribution).not.toMatch(/License/);
    await db.delete(schema.game).where(eq(schema.game.id, rechecked.gameId));
    invalidateCatalog();
  });

  it("sends Unity WebGL exports to review and unpacks their compressed build files", async () => {
    const files = (...paths: string[]) => paths.map((p) => ({ path: p, size: 100 }));
    const unity: RepoSnapshot = {
      ...snap("QuinnPainter/CrossConnect"),
      githubId: 999100, fullName: "someone/unity-game", name: "unity-game", owner: "someone", htmlUrl: "https://github.com/someone/unity-game",
      language: "C#", topics: [], description: "A small Unity game", readme: null, releases: [], hasPages: true, defaultBranch: "main",
      trees: {
        main: files("Assets/Scenes/Main.unity", "ProjectSettings/ProjectVersion.txt"),
        "gh-pages": files("index.html", "Build/Game.loader.js", "Build/Game.framework.js.br", "Build/Game.wasm.br", "Build/Game.data.gz", "TemplateData/style.css"),
      },
      heads: { main: { sha: "a".repeat(40), date: null }, "gh-pages": { sha: "b".repeat(40), date: null } },
    };
    const r = await ingestSnapshot(unity, { enqueueInstall: false });
    expect(r.status).toBe("pending_review");
    expect(r.classification).toMatchObject({ kind: "html5", platform: "web", adapter: "unity-webgl" });
    const g = await db.query.game.findFirst({ where: eq(schema.game.id, r.gameId) });
    expect(g!.launchConfig).toMatchObject({ type: "html5", ref: "gh-pages", path: "", entry: "index.html", engine: "unity" });
    expect(g!.browserCompat).toMatchObject({ webgl: true, wasm: true });
    const tags = await db.select({ name: schema.tag.name }).from(schema.gameTag).innerJoin(schema.tag, eq(schema.tag.id, schema.gameTag.tagId)).where(eq(schema.gameTag.gameId, r.gameId));
    expect(tags.map((t) => t.name)).toContain("Unity");

    // Builds made without "decompression fallback" are unpacked at install; .unityweb files are Unity's own business.
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gd-unity-"));
    fs.mkdirSync(path.join(dir, "Build"));
    const wasm = Buffer.from([0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00]);
    fs.writeFileSync(path.join(dir, "Build/Game.wasm.br"), zlib.brotliCompressSync(wasm));
    fs.writeFileSync(path.join(dir, "Build/Game.data.gz"), zlib.gzipSync(Buffer.from("UnityWebData1.0")));
    const unityweb = zlib.gzipSync(Buffer.from("framework"));
    fs.writeFileSync(path.join(dir, "Build/Game.framework.js.unityweb"), unityweb);
    expect(await unpackUnityBuild(dir)).toBe(2);
    expect(fs.readFileSync(path.join(dir, "Build/Game.wasm.br"))).toEqual(wasm);
    expect(fs.readFileSync(path.join(dir, "Build/Game.data.gz")).toString()).toBe("UnityWebData1.0");
    expect(fs.readFileSync(path.join(dir, "Build/Game.framework.js.unityweb"))).toEqual(unityweb);
    fs.rmSync(dir, { recursive: true, force: true });
    await db.delete(schema.game).where(eq(schema.game.id, r.gameId));
    invalidateCatalog();
  });

  it("searches and filters the catalog", async () => {
    invalidateCatalog();
    expect((await listGames({ q: "2048" })).items[0]?.title).toBe("2048");
    expect((await listGames({ q: "card matching" })).items[0]?.title).toBe("Concentration Room");
    expect((await listGames({ genre: "puzzle" })).total).toBeGreaterThanOrEqual(2);
    const s = await suggest("conc");
    expect(s.games[0]?.title).toBe("Concentration Room");
    const shelves = await getStoreShelves();
    expect(shelves.mostPlayed).toHaveLength(0); // no fake play counts
    expect(shelves.topRated).toHaveLength(0); // no fake ratings
  });

  it("tracks library, wishlist and play sessions", async () => {
    const alice = await makeUser("alice");
    await addToWishlist(alice.id, retroId);
    expect((await getWishlist(alice.id))[0].title).toBe("Concentration Room");
    await addToLibrary(alice.id, gameId);
    const s = await startSession({ userId: alice.id, guestId: null }, gameId);
    // pretend 40 seconds passed since the last heartbeat
    await db.update(schema.playSession).set({ lastHeartbeatAt: sql`now() - interval '40 seconds'` }).where(eq(schema.playSession.id, s.id));
    expect((await heartbeat(s.id, { userId: alice.id, guestId: null })).durationSeconds).toBeGreaterThanOrEqual(39);
    await db.update(schema.playSession).set({ lastHeartbeatAt: sql`now() - interval '30 seconds'` }).where(eq(schema.playSession.id, s.id));
    const ended = await endSession(s.id, { userId: alice.id, guestId: null }, {});
    expect(ended.durationSeconds).toBeGreaterThanOrEqual(69);
    const lib = await getLibrary(alice.id);
    expect(lib[0].playtimeSeconds).toBeGreaterThanOrEqual(69);
    expect(lib[0].lastPlayedAt).not.toBeNull();
    // heartbeats can't inflate playtime after long gaps (sleeping tabs)
    const s2 = await startSession({ userId: alice.id, guestId: null }, gameId);
    await db.update(schema.playSession).set({ lastHeartbeatAt: sql`now() - interval '2 hours'` }).where(eq(schema.playSession.id, s2.id));
    expect((await endSession(s2.id, { userId: alice.id, guestId: null }, {})).durationSeconds).toBeLessThanOrEqual(90);
    // starting a game that isn't in the library adds it (free to play)
    const s3 = await startSession({ userId: alice.id, guestId: null }, retroId).catch((e) => e);
    expect(String(s3)).toMatch(/no playable browser build/); // croom has no installed build in this test DB
  });

  it("supports reviews with helpful votes and genuine summaries", async () => {
    const alice = (await db.query.user.findFirst({ where: eq(schema.user.username, "alice") }))!;
    const bob = await makeUser("bob");
    const review = await upsertReview(alice, gameId, { recommended: true, body: "Simple, addictive and plays great in the browser." });
    const g = await db.query.game.findFirst({ where: eq(schema.game.id, gameId) });
    expect(g).toMatchObject({ reviewCount: 1, positiveReviewCount: 1 });
    await voteReview(bob, review.id, true);
    const list = await listReviews(gameId, { viewerId: bob.id });
    expect(list.items[0]).toMatchObject({ helpfulCount: 1, myVote: true });
    await expect(voteReview(alice, review.id, true)).rejects.toThrow(/own review/);
    const notes = await db.select().from(schema.notification).where(eq(schema.notification.userId, alice.id));
    expect(notes.some((n) => n.type === "review_vote")).toBe(true);
  });

  it("runs discussions with replies and reply notifications", async () => {
    const alice = (await db.query.user.findFirst({ where: eq(schema.user.username, "alice") }))!;
    const bob = (await db.query.user.findFirst({ where: eq(schema.user.username, "bob") }))!;
    const d = await createDiscussion(alice, { gameId, title: "Best strategy?", body: "Corners or edges?" });
    await replyToDiscussion(bob, d.id, "Keep your biggest tile in a corner.");
    const row = await db.query.discussion.findFirst({ where: eq(schema.discussion.id, d.id) });
    expect(row!.replyCount).toBe(1);
    const notes = await db.select().from(schema.notification).where(eq(schema.notification.userId, alice.id));
    expect(notes.some((n) => n.type === "reply")).toBe(true);
  });

  it("handles friend requests, presence and private messages", async () => {
    const alice = (await db.query.user.findFirst({ where: eq(schema.user.username, "alice") }))!;
    const bob = (await db.query.user.findFirst({ where: eq(schema.user.username, "bob") }))!;
    await expect(sendMessage(alice, bob.id, "hi")).rejects.toThrow(/only accepts messages from friends/);
    const req = await sendFriendRequest(alice, "bob");
    await respondToRequest(bob, (req as { requestId: string }).requestId, true);
    expect((await listFriends(alice.id)).map((f) => f.username)).toEqual(["bob"]);
    await sendMessage(alice, bob.id, "Want to race in HexGL?");
    const t = await thread(bob.id, alice.id);
    expect(t.at(-1)).toMatchObject({ body: "Want to race in HexGL?", fromMe: false });
  });

  it("recommends games from a user's tastes and has a default for new users", async () => {
    const alice = (await db.query.user.findFirst({ where: eq(schema.user.username, "alice") }))!;
    const recs = await recommend(alice.id, 5);
    expect(recs.every((r) => r.id !== gameId)).toBe(true); // excludes owned games
    expect(recs.length).toBeGreaterThan(0);
    const fresh = await recommend(null, 5);
    expect(fresh.length).toBeGreaterThan(0);
    expect(fresh[0].reasons.length).toBeGreaterThan(0);
  });

  it("deleting an account removes personal data but keeps discussion threads", async () => {
    const bob = (await db.query.user.findFirst({ where: eq(schema.user.username, "bob") }))!;
    await db.delete(schema.user).where(eq(schema.user.id, bob.id));
    const replies = await db.select().from(schema.reply);
    expect(replies[0].authorId).toBeNull();
    expect(await db.select().from(schema.reviewVote)).toHaveLength(0);
  });
  it("takes game submissions from players through checks, review and notifications", async () => {
    const user = await makeUser("submitter");
    const admin = await makeUser("reviewer");
    expect(parseRepoInput("https://github.com/QuinnPainter/CrossConnect/tree/main/src")).toBe("QuinnPainter/CrossConnect");
    expect(parseRepoInput("QuinnPainter/CrossConnect.git")).toBe("QuinnPainter/CrossConnect");
    expect(() => parseRepoInput("https://example.com/game")).toThrow(/GitHub repository/);

    // Already in the store: nothing to submit.
    const dup = await createSubmission(user, "https://github.com/gabrielecirulli/2048");
    expect(dup.duplicate?.slug).toBe("2048");
    expect(dup.submission).toBeNull();

    // An eligible repository goes to the review queue with the player's note.
    const ok = await createSubmission(user, "https://github.com/QuinnPainter/CrossConnect", "A neat Numberlink-style puzzle");
    expect(ok.submission!.status).toBe("queued");
    const jobs = await db.select().from(schema.syncJob).where(eq(schema.syncJob.type, "process_submission"));
    expect(jobs.some((j) => j.payload.submissionId === ok.submission!.id)).toBe(true);
    const again = await createSubmission(user, "QuinnPainter/CrossConnect");
    expect(again.submission!.id).toBe(ok.submission!.id); // no duplicate while it's open
    const checked = await processSubmission(ok.submission!.id, async () => snap("QuinnPainter/CrossConnect"));
    expect(checked!.status).toBe("in_review");
    const crossConnect = await db.query.game.findFirst({ where: eq(schema.game.id, checked!.gameId!) });
    expect(crossConnect!.status).toBe("pending_review");
    expect(crossConnect!.reviewNotes).toContain("@submitter");

    // A repository without a license still goes to review.
    const unlicensed = { ...snap("QuinnPainter/CrossConnect"), githubId: 999001, fullName: "someone/unlicensed-game", name: "unlicensed-game", owner: "someone", htmlUrl: "https://github.com/someone/unlicensed-game", licenseSpdx: null, licenseText: null };
    const noLicense = await createSubmission(user, "someone/unlicensed-game");
    expect((await processSubmission(noLicense.submission!.id, async () => unlicensed))!.status).toBe("in_review");

    // A repository with nothing GameDeck can play can't be added, and the player is told why.
    const noBuild = { ...snap("SimonLarsen/tobutobugirl"), githubId: 999002, fullName: "someone/no-build-game", name: "no-build-game", owner: "someone", htmlUrl: "https://github.com/someone/no-build-game", description: null, readme: null };
    const bad = await createSubmission(user, "someone/no-build-game");
    const badChecked = await processSubmission(bad.submission!.id, async () => noBuild);
    expect(badChecked!.status).toBe("not_eligible");
    expect(badChecked!.message).toMatch(/ROM|build/);

    // A repository that doesn't exist.
    const gone = await createSubmission(user, "someone/missing");
    expect((await processSubmission(gone.submission!.id, async () => null))!.status).toBe("failed");

    // Publishing the game closes the submission and notifies the player.
    await setGameStatus(admin, crossConnect!.id, "approved", undefined, { force: true });
    const mine = await listSubmissions(user);
    expect(mine.find((x) => x.id === ok.submission!.id)!.status).toBe("approved");
    const notes = await db.select().from(schema.notification).where(eq(schema.notification.userId, user.id));
    expect(notes.map((n) => n.title)).toEqual(expect.arrayContaining(["CrossConnect is now on GameDeck", "Unlicensed Game is waiting for review", "No Build Game can't be added", "someone/missing couldn't be checked"]));

    // At most five submissions a day.
    for (let i = (await listSubmissions(user)).length; i < SUBMISSIONS_PER_DAY; i++) await createSubmission(user, `someone/extra-${i}`);
    await expect(createSubmission(user, "someone/one-too-many")).rejects.toThrow(/up to 5/);
    invalidateCatalog();
  });
});
