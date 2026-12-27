import { handle } from "@/server/api";
import { platformStats } from "@/server/modules/admin";
import { requireAdmin } from "@/server/session";

export const GET = handle(async () => {
  await requireAdmin();
  return platformStats();
});
