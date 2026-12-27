import { eq } from "drizzle-orm";
import { handle } from "@/server/api";
import { db, schema } from "@/server/db";
import { saveUpload } from "@/server/modules/community";
import { HttpError, requireViewer } from "@/server/session";

export const POST = handle(async (req: Request) => {
  const v = await requireViewer();
  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof File)) throw new HttpError(400, "Choose an image.");
  const url = await saveUpload("avatars", Buffer.from(await file.arrayBuffer()), 2 * 1024 * 1024);
  await db.update(schema.user).set({ image: url }).where(eq(schema.user.id, v.id));
  return { image: url };
});
