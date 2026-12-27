import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { db, schema } from "@/server/db";
import { HttpError } from "@/server/session";
import { hydrateCards, isPlayable, PUBLIC, type GameCardData } from "@/server/modules/catalog/queries";
import { recordActivity } from "@/server/modules/social/activity";

export type LibraryItem = GameCardData & {
  entryId: string;
  favorite: boolean;
  hidden: boolean;
  playtimeSeconds: number;
  lastPlayedAt: string | null;
  addedAt: string;
  collectionIds: string[];
  updateAvailable: boolean;
};

export type LibrarySort = "title" | "recent" | "playtime" | "added";

async function requireGame(gameId: string) {
  const g = await db.query.game.findFirst({ where: and(eq(schema.game.id, gameId), PUBLIC) });
  if (!g) throw new HttpError(404, "Game not found");
  return g;
}

export async function getLibrary(userId: string, opts: { sort?: LibrarySort; q?: string; favorites?: boolean; collectionId?: string; playable?: boolean; includeHidden?: boolean } = {}) {
  const entries = await db.select().from(schema.libraryEntry).where(eq(schema.libraryEntry.userId, userId));
  const games = entries.length ? await db.select().from(schema.game).where(and(inArray(schema.game.id, entries.map((e) => e.gameId)), PUBLIC)) : [];
  const cards = await hydrateCards(games);
  const memberships = entries.length
    ? await db
        .select({ collectionId: schema.collectionGame.collectionId, gameId: schema.collectionGame.gameId })
        .from(schema.collectionGame)
        .innerJoin(schema.collection, eq(schema.collection.id, schema.collectionGame.collectionId))
        .where(eq(schema.collection.userId, userId))
    : [];
  const gameMap = new Map(games.map((g) => [g.id, g]));
  let items: LibraryItem[] = cards.map((c) => {
    const e = entries.find((x) => x.gameId === c.id)!;
    const g = gameMap.get(c.id)!;
    return {
      ...c,
      entryId: e.id,
      favorite: e.favorite,
      hidden: e.hidden,
      playtimeSeconds: e.playtimeSeconds,
      lastPlayedAt: e.lastPlayedAt?.toISOString() ?? null,
      addedAt: e.addedAt.toISOString(),
      collectionIds: memberships.filter((m) => m.gameId === c.id).map((m) => m.collectionId),
      updateAvailable: !!e.lastSeenVersionId && !!g.currentVersionId && e.lastSeenVersionId !== g.currentVersionId,
    };
  });
  if (!opts.includeHidden) items = items.filter((i) => !i.hidden);
  if (opts.q) items = items.filter((i) => `${i.title} ${i.developer}`.toLowerCase().includes(opts.q!.toLowerCase()));
  if (opts.favorites) items = items.filter((i) => i.favorite);
  if (opts.playable) items = items.filter((i) => i.playable);
  if (opts.collectionId) items = items.filter((i) => i.collectionIds.includes(opts.collectionId!));
  const sorters: Record<LibrarySort, (a: LibraryItem, b: LibraryItem) => number> = {
    title: (a, b) => a.title.localeCompare(b.title),
    recent: (a, b) => (b.lastPlayedAt ?? "").localeCompare(a.lastPlayedAt ?? "") || a.title.localeCompare(b.title),
    playtime: (a, b) => b.playtimeSeconds - a.playtimeSeconds || a.title.localeCompare(b.title),
    added: (a, b) => b.addedAt.localeCompare(a.addedAt),
  };
  return items.sort(sorters[opts.sort ?? "title"]);
}

export async function libraryState(userId: string | null, gameId: string) {
  if (!userId) return { inLibrary: false, favorite: false, inWishlist: false, playtimeSeconds: 0, lastPlayedAt: null as string | null, collectionIds: [] as string[] };
  const [entry, wish, cols] = await Promise.all([
    db.query.libraryEntry.findFirst({ where: and(eq(schema.libraryEntry.userId, userId), eq(schema.libraryEntry.gameId, gameId)) }),
    db.query.wishlistEntry.findFirst({ where: and(eq(schema.wishlistEntry.userId, userId), eq(schema.wishlistEntry.gameId, gameId)) }),
    db
      .select({ id: schema.collectionGame.collectionId })
      .from(schema.collectionGame)
      .innerJoin(schema.collection, eq(schema.collection.id, schema.collectionGame.collectionId))
      .where(and(eq(schema.collection.userId, userId), eq(schema.collectionGame.gameId, gameId))),
  ]);
  return {
    inLibrary: !!entry,
    favorite: entry?.favorite ?? false,
    inWishlist: !!wish,
    playtimeSeconds: entry?.playtimeSeconds ?? 0,
    lastPlayedAt: entry?.lastPlayedAt?.toISOString() ?? null,
    collectionIds: cols.map((c) => c.id),
  };
}

export async function addToLibrary(userId: string, gameId: string) {
  const g = await requireGame(gameId);
  const [row] = await db
    .insert(schema.libraryEntry)
    .values({ userId, gameId, lastSeenVersionId: g.currentVersionId })
    .onConflictDoNothing()
    .returning();
  if (row) await recordActivity(userId, "library_add", { gameId });
  return { added: !!row };
}

export async function removeFromLibrary(userId: string, gameId: string) {
  await db.delete(schema.libraryEntry).where(and(eq(schema.libraryEntry.userId, userId), eq(schema.libraryEntry.gameId, gameId)));
  return { removed: true };
}

export async function updateLibraryEntry(userId: string, gameId: string, patch: { favorite?: boolean; hidden?: boolean; acknowledgeUpdate?: boolean }) {
  const entry = await db.query.libraryEntry.findFirst({ where: and(eq(schema.libraryEntry.userId, userId), eq(schema.libraryEntry.gameId, gameId)) });
  if (!entry) {
    if (patch.favorite) await addToLibrary(userId, gameId);
    else throw new HttpError(404, "Game is not in your library");
  }
  const g = patch.acknowledgeUpdate ? await requireGame(gameId) : null;
  await db
    .update(schema.libraryEntry)
    .set({
      ...(patch.favorite !== undefined ? { favorite: patch.favorite } : {}),
      ...(patch.hidden !== undefined ? { hidden: patch.hidden } : {}),
      ...(g ? { lastSeenVersionId: g.currentVersionId } : {}),
    })
    .where(and(eq(schema.libraryEntry.userId, userId), eq(schema.libraryEntry.gameId, gameId)));
  return { ok: true };
}

/* ── collections ─────────────────────────────────── */

export async function listCollections(userId: string) {
  return db
    .select({ id: schema.collection.id, name: schema.collection.name, count: sql<number>`(SELECT count(*)::int FROM collection_game cg WHERE cg.collection_id = ${schema.collection.id})` })
    .from(schema.collection)
    .where(eq(schema.collection.userId, userId))
    .orderBy(asc(schema.collection.name));
}

export async function createCollection(userId: string, name: string) {
  const clean = name.trim().slice(0, 40);
  if (!clean) throw new HttpError(400, "Collection name is required");
  const [row] = await db.insert(schema.collection).values({ userId, name: clean }).onConflictDoNothing().returning();
  if (!row) throw new HttpError(409, "You already have a collection with that name");
  return row;
}

async function ownCollection(userId: string, id: string) {
  const c = await db.query.collection.findFirst({ where: and(eq(schema.collection.id, id), eq(schema.collection.userId, userId)) });
  if (!c) throw new HttpError(404, "Collection not found");
  return c;
}

export async function renameCollection(userId: string, id: string, name: string) {
  await ownCollection(userId, id);
  await db.update(schema.collection).set({ name: name.trim().slice(0, 40) }).where(eq(schema.collection.id, id));
  return { ok: true };
}

export async function deleteCollection(userId: string, id: string) {
  await ownCollection(userId, id);
  await db.delete(schema.collection).where(eq(schema.collection.id, id));
  return { ok: true };
}

export async function setCollectionMembership(userId: string, collectionId: string, gameId: string, member: boolean) {
  await ownCollection(userId, collectionId);
  if (member) {
    await addToLibrary(userId, gameId);
    await db.insert(schema.collectionGame).values({ collectionId, gameId }).onConflictDoNothing();
  } else {
    await db.delete(schema.collectionGame).where(and(eq(schema.collectionGame.collectionId, collectionId), eq(schema.collectionGame.gameId, gameId)));
  }
  return { ok: true };
}

/* ── wishlist ─────────────────────────────────── */

export async function getWishlist(userId: string, opts: { sort?: "position" | "added" | "title" | "rating"; genre?: string } = {}) {
  const entries = await db.select().from(schema.wishlistEntry).where(eq(schema.wishlistEntry.userId, userId)).orderBy(asc(schema.wishlistEntry.position), desc(schema.wishlistEntry.addedAt));
  const games = entries.length ? await db.select().from(schema.game).where(and(inArray(schema.game.id, entries.map((e) => e.gameId)), PUBLIC)) : [];
  const cards = await hydrateCards(games);
  let items = entries
    .map((e) => {
      const c = cards.find((x) => x.id === e.gameId);
      return c ? { ...c, wishlistId: e.id, addedAt: e.addedAt.toISOString(), position: e.position, awaitingPlayable: e.awaitingPlayable } : null;
    })
    .filter((x): x is NonNullable<typeof x> => !!x);
  if (opts.genre) items = items.filter((i) => i.genres.some((g) => g.slug === opts.genre));
  if (opts.sort === "added") items.sort((a, b) => b.addedAt.localeCompare(a.addedAt));
  if (opts.sort === "title") items.sort((a, b) => a.title.localeCompare(b.title));
  if (opts.sort === "rating") items.sort((a, b) => b.positiveReviewCount / (b.reviewCount || 1) - a.positiveReviewCount / (a.reviewCount || 1));
  return items;
}

export async function addToWishlist(userId: string, gameId: string) {
  const g = await requireGame(gameId);
  const [{ max }] = await db.select({ max: sql<number>`coalesce(max(position), 0)::int` }).from(schema.wishlistEntry).where(eq(schema.wishlistEntry.userId, userId));
  const [row] = await db
    .insert(schema.wishlistEntry)
    .values({ userId, gameId, position: max + 1, awaitingPlayable: !isPlayable(g) })
    .onConflictDoNothing()
    .returning();
  if (row) await recordActivity(userId, "wishlist", { gameId });
  return { added: !!row };
}

export async function removeFromWishlist(userId: string, gameId: string) {
  await db.delete(schema.wishlistEntry).where(and(eq(schema.wishlistEntry.userId, userId), eq(schema.wishlistEntry.gameId, gameId)));
  return { removed: true };
}

export async function reorderWishlist(userId: string, gameIds: string[]) {
  await db.transaction(async (tx) => {
    for (const [i, gameId] of gameIds.entries()) {
      await tx.update(schema.wishlistEntry).set({ position: i + 1 }).where(and(eq(schema.wishlistEntry.userId, userId), eq(schema.wishlistEntry.gameId, gameId)));
    }
  });
  return { ok: true };
}

export async function wishlistCount(userId: string) {
  const [r] = await db.select({ n: sql<number>`count(*)::int` }).from(schema.wishlistEntry).where(eq(schema.wishlistEntry.userId, userId));
  return r?.n ?? 0;
}
