import { z } from "zod";
import { body, handle } from "@/server/api";
import { deleteCollection, renameCollection } from "@/server/modules/library";
import { requireViewer } from "@/server/session";

export const PATCH = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const v = await requireViewer();
  const { name } = await body(req, z.object({ name: z.string().min(1).max(40) }));
  return renameCollection(v.id, (await ctx.params).id, name);
});
export const DELETE = handle(async (_req: Request, ctx: { params: Promise<{ id: string }> }) => deleteCollection((await requireViewer()).id, (await ctx.params).id));
