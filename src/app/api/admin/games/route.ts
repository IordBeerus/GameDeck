import { handle } from "@/server/api";
import { reviewQueue } from "@/server/modules/admin";
import { requireAdmin } from "@/server/session";

export const GET = handle(async (req: Request) => {
  await requireAdmin();
  const p = new URL(req.url).searchParams;
  return reviewQueue((p.get("status") as "pending_review") ?? "pending_review", { q: p.get("q") ?? undefined, page: Number(p.get("page") ?? 1) });
});
