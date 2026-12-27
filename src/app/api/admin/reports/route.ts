import { handle } from "@/server/api";
import { listReports } from "@/server/modules/admin";
import { requireAdmin } from "@/server/session";

export const GET = handle(async (req: Request) => {
  await requireAdmin();
  return { items: await listReports((new URL(req.url).searchParams.get("status") as "open") ?? "open") };
});
