import { handle } from "@/server/api";
import { db, schema } from "@/server/db";
import { getViewer } from "@/server/session";

export const POST = handle(async (_req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const v = await getViewer();
  if (!v) return { recorded: false };
  await db.insert(schema.gameView).values({ userId: v.id, gameId: id }).onConflictDoUpdate({ target: [schema.gameView.userId, schema.gameView.gameId], set: { viewedAt: new Date() } });
  return { recorded: true };
});
