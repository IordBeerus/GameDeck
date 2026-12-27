import { z } from "zod";
import { body, handle } from "@/server/api";
import { listFriends, pendingRequests, sendFriendRequest } from "@/server/modules/social";
import { requireViewer } from "@/server/session";

export const GET = handle(async () => {
  const v = await requireViewer();
  const [friends, pending] = await Promise.all([listFriends(v.id), pendingRequests(v.id)]);
  return { friends, ...pending };
});
export const POST = handle(async (req: Request) => sendFriendRequest(await requireViewer(), (await body(req, z.object({ username: z.string().min(1).max(40) }))).username));
