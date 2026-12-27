import { and, asc, desc, eq } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AdminGameEditor } from "@/components/admin/admin-game-editor";
import { db, schema } from "@/server/db";
import { gameOrigin } from "@/server/env";
import { publishReadiness } from "@/server/modules/admin";
import { entryPath } from "@/server/modules/launch/adapters";

export const metadata = { title: "Review game" };

export default async function AdminGamePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const g = await db.query.game.findFirst({ where: eq(schema.game.id, id), with: { repository: true } });
  if (!g) notFound();
  const [assets, versions, tags, genres, jobs] = await Promise.all([
    db.select().from(schema.gameAsset).where(eq(schema.gameAsset.gameId, id)).orderBy(asc(schema.gameAsset.position)),
    db.select().from(schema.gameVersion).where(eq(schema.gameVersion.gameId, id)).orderBy(desc(schema.gameVersion.createdAt)).limit(10),
    db.select({ name: schema.tag.name }).from(schema.gameTag).innerJoin(schema.tag, eq(schema.tag.id, schema.gameTag.tagId)).where(eq(schema.gameTag.gameId, id)),
    db.select({ name: schema.genre.name }).from(schema.gameGenre).innerJoin(schema.genre, eq(schema.genre.id, schema.gameGenre.genreId)).where(eq(schema.gameGenre.gameId, id)),
    db.select().from(schema.syncJob).where(and(eq(schema.syncJob.type, "install_build"))).orderBy(desc(schema.syncJob.createdAt)).limit(1),
  ]);
  const { repository: repo, ...game } = g;
  // Serialize Dates for the client component.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const json = (v: unknown): any => JSON.parse(JSON.stringify(v));
  return (
    <div>
      <nav className="mb-2 text-[12px] text-gd-dim"><Link href="/admin/review" className="hover:text-white">Games</Link> › {game.title}</nav>
      <AdminGameEditor
        game={json(game)}
        repo={json({ ...repo, readme: undefined, licenseText: repo.licenseText?.slice(0, 4000) ?? null })}
        assets={json(assets)}
        versions={json(versions.map((v) => ({ ...v, manifest: undefined })))}
        tags={tags.map((t) => t.name)}
        genres={genres.map((x) => x.name)}
        readiness={publishReadiness(g, repo)}
        previewUrl={`${gameOrigin(game.slug)}/${entryPath(game.launchConfig)}`}
        lastJob={jobs[0] ? json(jobs[0]) : null}
      />
    </div>
  );
}
