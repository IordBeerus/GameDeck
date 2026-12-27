import { eq, sql } from "drizzle-orm";
import { headers } from "next/headers";
import { cache } from "react";
import { auth } from "./auth";
import { db, schema } from "./db";

export type Viewer = typeof schema.user.$inferSelect;

/** Current signed-in user (full DB row) or null. Cached per request. */
export const getViewer = cache(async (): Promise<Viewer | null> => {
  const session = await auth.api.getSession({ headers: await headers() }).catch(() => null);
  if (!session?.user) return null;
  const viewer = await db.query.user.findFirst({ where: eq(schema.user.id, session.user.id) });
  if (!viewer) return null;
  // presence: update last-seen at most once a minute
  if (!viewer.lastSeenAt || Date.now() - viewer.lastSeenAt.getTime() > 60_000) {
    await db.update(schema.user).set({ lastSeenAt: sql`now()` }).where(eq(schema.user.id, viewer.id));
  }
  return viewer;
});

export const getViewerSettings = cache(async (userId: string) => {
  const row = await db.query.userSettings.findFirst({ where: eq(schema.userSettings.userId, userId) });
  if (row) return row;
  const [created] = await db.insert(schema.userSettings).values({ userId }).onConflictDoNothing().returning();
  return created ?? (await db.query.userSettings.findFirst({ where: eq(schema.userSettings.userId, userId) }))!;
});

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export async function requireViewer() {
  const v = await getViewer();
  if (!v) throw new HttpError(401, "Sign in to do that.");
  return v;
}

export async function requireAdmin() {
  const v = await requireViewer();
  if (v.role !== "admin") throw new HttpError(403, "Administrator access required.");
  return v;
}
