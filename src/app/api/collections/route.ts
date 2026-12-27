import { z } from "zod";
import { body, handle } from "@/server/api";
import { createCollection, listCollections } from "@/server/modules/library";
import { requireViewer } from "@/server/session";

export const GET = handle(async () => ({ items: await listCollections((await requireViewer()).id) }));
export const POST = handle(async (req: Request) => {
  const v = await requireViewer();
  const { name } = await body(req, z.object({ name: z.string().min(1).max(40) }));
  return createCollection(v.id, name);
});
