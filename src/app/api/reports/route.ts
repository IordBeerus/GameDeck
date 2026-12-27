import { z } from "zod";
import { body, handle } from "@/server/api";
import { createReport } from "@/server/modules/community";
import { requireViewer } from "@/server/session";

export const POST = handle(async (req: Request) => {
  const input = await body(
    req,
    z.object({ targetType: z.enum(["review", "discussion", "reply", "screenshot", "user", "message"]), targetId: z.string().min(1), reason: z.string().min(2).max(80), details: z.string().max(1000).optional() }),
  );
  return createReport(await requireViewer(), input);
});
