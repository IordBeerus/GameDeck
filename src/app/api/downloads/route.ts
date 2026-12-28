import { desc, eq, inArray } from "drizzle-orm";
import { handle } from "@/server/api";
import { db, schema } from "@/server/db";
import { gameOrigin, sharedGameOrigin } from "@/server/env";
import { getLibrary } from "@/server/modules/library";
import { getAdapter } from "@/server/modules/launch/adapters";
import { getViewer } from "@/server/session";

/** Library games with their hosted build versions, offline support and update history. */
export const GET = handle(async (req: Request) => {
  const v = await getViewer();
  const slugs = (new URL(req.url).searchParams.get("slugs") ?? "").split(",").filter(Boolean);
  let items: { id: string; slug: string; title: string; platform: string; adapter: string; playable: boolean; updateAvailable?: boolean; capsule: string | null }[] = [];
  if (v) {
    items = (await getLibrary(v.id, { includeHidden: true })).map((g) => ({ id: g.id, slug: g.slug, title: g.title, platform: g.platform, adapter: g.adapter, playable: g.playable, updateAvailable: g.updateAvailable, capsule: g.art.capsule }));
  } else if (slugs.length) {
    const rows = await db.select().from(schema.game).where(inArray(schema.game.slug, slugs.slice(0, 50)));
    items = rows.map((g) => ({ id: g.id, slug: g.slug, title: g.title, platform: g.platform, adapter: g.adapter, playable: g.adapter !== "none" && !!g.currentVersionId, capsule: null }));
  }
  const ids = items.map((i) => i.id);
  const versions = ids.length ? await db.select().from(schema.gameVersion).where(inArray(schema.gameVersion.gameId, ids)).orderBy(desc(schema.gameVersion.createdAt)) : [];
  const games = ids.length ? await db.select({ id: schema.game.id, currentVersionId: schema.game.currentVersionId }).from(schema.game).where(inArray(schema.game.id, ids)) : [];
  // Offline installs register a service worker at the root of a game's own origin.
  const shared = sharedGameOrigin();
  return {
    offlineUnavailable: shared ? "Offline installs aren't available on this server, because its games share one web address." : null,
    items: items.map((i) => {
      const current = games.find((g) => g.id === i.id)?.currentVersionId ?? null;
      const vs = versions.filter((x) => x.gameId === i.id);
      const cur = vs.find((x) => x.id === current);
      return {
        ...i,
        origin: gameOrigin(i.slug),
        offlineSupported: !shared && i.playable && getAdapter(i.adapter).offline,
        currentVersion: cur ? { id: cur.id, version: cur.version, sizeBytes: cur.sizeBytes, fileCount: cur.fileCount, installedAt: cur.installedAt?.toISOString() ?? null } : null,
        history: vs.slice(0, 8).map((x) => ({ id: x.id, version: x.version, name: x.name, status: x.buildStatus, publishedAt: x.publishedAt?.toISOString() ?? null, installedAt: x.installedAt?.toISOString() ?? null, sizeBytes: x.sizeBytes, url: x.url })),
      };
    }),
  };
});
