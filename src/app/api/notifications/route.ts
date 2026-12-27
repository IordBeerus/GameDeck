import { handle } from "@/server/api";
import { listNotifications } from "@/server/modules/notifications";
import { requireViewer } from "@/server/session";

export const GET = handle(async (req: Request) => {
  const v = await requireViewer();
  const before = new URL(req.url).searchParams.get("before");
  return { items: await listNotifications(v.id, 30, before ? new Date(before) : undefined) };
});
