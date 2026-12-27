import { handle } from "@/server/api";
import { deleteReview } from "@/server/modules/community";
import { requireViewer } from "@/server/session";

export const DELETE = handle(async (_req: Request, ctx: { params: Promise<{ id: string }> }) => deleteReview(await requireViewer(), (await ctx.params).id));
