import { handle } from "@/server/api";
import { deleteOwnPost } from "@/server/modules/community";
import { requireViewer } from "@/server/session";

export const DELETE = handle(async (_req: Request, ctx: { params: Promise<{ id: string }> }) => deleteOwnPost(await requireViewer(), "reply", (await ctx.params).id));
