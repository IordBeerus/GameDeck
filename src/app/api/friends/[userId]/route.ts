import { handle } from "@/server/api";
import { removeFriend } from "@/server/modules/social";
import { requireViewer } from "@/server/session";

export const DELETE = handle(async (_req: Request, ctx: { params: Promise<{ userId: string }> }) => removeFriend(await requireViewer(), (await ctx.params).userId));
