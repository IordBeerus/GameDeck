import { z } from "zod";
import { body, handle } from "@/server/api";
import { enqueueJob } from "@/server/jobs/queue";
import { requireAdmin } from "@/server/session";

export const POST = handle(async (req: Request) => {
  const admin = await requireAdmin();
  const { fullName } = await body(req, z.object({ fullName: z.string().regex(/^[\w.-]+\/[\w.-]+$/, "Use the owner/repository format") }));
  return enqueueJob("refresh_repo", { fullName }, { createdById: admin.id });
});
