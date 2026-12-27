import { z } from "zod";
import { body, handle } from "@/server/api";
import { db, schema } from "@/server/db";
import { getViewer } from "@/server/session";

export const POST = handle(async (req: Request) => {
  const { gameId } = await body(req, z.object({ gameId: z.string() }));
  const v = await getViewer();
  if (!v) return { recorded: false };
  await db
    .insert(schema.gameView)
    .values({ userId: v.id, gameId, queueDismissed: true })
    .onConflictDoUpdate({ target: [schema.gameView.userId, schema.gameView.gameId], set: { queueDismissed: true, viewedAt: new Date() } });
  return { recorded: true };
});
