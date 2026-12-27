import { z } from "zod";
import { body, handle } from "@/server/api";
import { recentJobs } from "@/server/modules/admin";
import { enqueueJob } from "@/server/jobs/queue";
import { requireAdmin } from "@/server/session";

export const GET = handle(async () => {
  await requireAdmin();
  return { items: await recentJobs(80) };
});
export const POST = handle(async (req: Request) => {
  const admin = await requireAdmin();
  const { type, payload } = await body(req, z.object({ type: z.enum(["discover", "refresh_all", "check_updates", "cleanup_sessions"]), payload: z.record(z.string(), z.unknown()).optional() }));
  return enqueueJob(type, payload ?? {}, { createdById: admin.id });
});
