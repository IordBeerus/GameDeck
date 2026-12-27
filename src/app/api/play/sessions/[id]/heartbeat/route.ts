import { handle } from "@/server/api";
import { guestId } from "@/server/http";
import { heartbeat } from "@/server/modules/play";
import { getViewer } from "@/server/session";

export const POST = handle(async (_req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const v = await getViewer();
  return heartbeat((await ctx.params).id, { userId: v?.id ?? null, guestId: v ? null : await guestId(false) });
});
