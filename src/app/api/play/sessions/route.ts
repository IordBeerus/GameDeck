import { z } from "zod";
import { body, handle } from "@/server/api";
import { guestId } from "@/server/http";
import { startSession } from "@/server/modules/play";
import { getViewer } from "@/server/session";

export const POST = handle(async (req: Request) => {
  const { gameId } = await body(req, z.object({ gameId: z.string() }));
  const v = await getViewer();
  const s = await startSession({ userId: v?.id ?? null, guestId: v ? null : await guestId() }, gameId);
  return { sessionId: s.id, startedAt: s.startedAt.toISOString(), tracked: !!v };
});
