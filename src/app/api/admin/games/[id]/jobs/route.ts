import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import { body, handle } from "@/server/api";
import { db, schema } from "@/server/db";
import { enqueueJob } from "@/server/jobs/queue";
import { HttpError, requireAdmin } from "@/server/session";

export const POST = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const admin = await requireAdmin();
  const gameId = (await ctx.params).id;
  const { action } = await body(req, z.object({ action: z.enum(["install", "check", "capture", "refresh"]) }));
  const g = await db.query.game.findFirst({ where: eq(schema.game.id, gameId), with: { repository: true } });
  if (!g) throw new HttpError(404, "Game not found");
  if (action === "refresh") return enqueueJob("refresh_repo", { fullName: g.repository.fullName }, { createdById: admin.id });
  if (action === "check") return enqueueJob("check_launch", { gameId, capture: false }, { createdById: admin.id });
  if (action === "capture") return enqueueJob("capture_screenshots", { gameId }, { createdById: admin.id });
  const v = await db.query.gameVersion.findFirst({ where: eq(schema.gameVersion.gameId, gameId), orderBy: desc(schema.gameVersion.createdAt) });
  if (!v) throw new HttpError(409, "No version to install. Refresh the repository first.");
  return enqueueJob("install_build", { gameId, versionId: v.id }, { createdById: admin.id });
});
