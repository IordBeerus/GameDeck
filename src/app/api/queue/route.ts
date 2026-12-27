import { handle } from "@/server/api";
import { discoveryQueue } from "@/server/modules/recommendations";
import { getViewer } from "@/server/session";

export const GET = handle(async (req: Request) => {
  const v = await getViewer();
  const seen = (new URL(req.url).searchParams.get("seen") ?? "").split(",").filter(Boolean).slice(0, 200);
  return { items: await discoveryQueue(v?.id ?? null, 12, seen) };
});
