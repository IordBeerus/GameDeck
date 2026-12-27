import { handle } from "@/server/api";
import { recommend } from "@/server/modules/recommendations";
import { getViewer } from "@/server/session";

export const GET = handle(async (req: Request) => {
  const v = await getViewer();
  const limit = Math.min(30, Number(new URL(req.url).searchParams.get("limit") ?? 12));
  return { items: await recommend(v?.id ?? null, limit) };
});
