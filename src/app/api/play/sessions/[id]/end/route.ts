import { handle } from "@/server/api";
import { guestId } from "@/server/http";
import { endSession } from "@/server/modules/play";
import { getViewer } from "@/server/session";

// Accepts JSON or a sendBeacon text payload: {"error": "..."}
export const POST = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const v = await getViewer();
  let error: string | null = null;
  try {
    const parsed = JSON.parse((await req.text()) || "{}");
    error = typeof parsed.error === "string" ? parsed.error.slice(0, 500) : null;
  } catch {}
  return endSession((await ctx.params).id, { userId: v?.id ?? null, guestId: v ? null : await guestId(false) }, { error });
});
