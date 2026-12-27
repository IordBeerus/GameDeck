import { z } from "zod";
import { body, handle } from "@/server/api";
import { libraryState, updateLibraryEntry } from "@/server/modules/library";
import { requireViewer } from "@/server/session";

export const GET = handle(async (_req: Request, ctx: { params: Promise<{ gameId: string }> }) => {
  const v = await requireViewer();
  return libraryState(v.id, (await ctx.params).gameId);
});
export const PATCH = handle(async (req: Request, ctx: { params: Promise<{ gameId: string }> }) => {
  const v = await requireViewer();
  const patch = await body(req, z.object({ favorite: z.boolean().optional(), hidden: z.boolean().optional(), acknowledgeUpdate: z.boolean().optional() }));
  return updateLibraryEntry(v.id, (await ctx.params).gameId, patch);
});
