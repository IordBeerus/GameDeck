import { handle } from "@/server/api";
import { searchUsers } from "@/server/modules/social";
import { getViewer } from "@/server/session";

export const GET = handle(async (req: Request) => {
  const v = await getViewer();
  return { items: await searchUsers(new URL(req.url).searchParams.get("q") ?? "", v?.id) };
});
