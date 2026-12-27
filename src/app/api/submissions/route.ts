import { z } from "zod";
import { body, handle } from "@/server/api";
import { createSubmission, listSubmissions } from "@/server/modules/submissions";
import { requireViewer } from "@/server/session";

export const GET = handle(async () => ({ submissions: await listSubmissions(await requireViewer()) }));

export const POST = handle(async (req: Request) => {
  const input = await body(req, z.object({ repo: z.string().min(3).max(300), note: z.string().max(500).optional() }));
  return createSubmission(await requireViewer(), input.repo, input.note ?? "");
});
