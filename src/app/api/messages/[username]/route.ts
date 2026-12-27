import { eq } from "drizzle-orm";
import { z } from "zod";
import { body, handle } from "@/server/api";
import { db, schema } from "@/server/db";
import { canMessage, presence, sendMessage, thread } from "@/server/modules/social";
import { HttpError, requireViewer } from "@/server/session";

async function other(username: string) {
  const u = await db.query.user.findFirst({ where: eq(schema.user.username, username.toLowerCase()) });
  if (!u) throw new HttpError(404, "User not found");
  return u;
}

export const GET = handle(async (req: Request, ctx: { params: Promise<{ username: string }> }) => {
  const v = await requireViewer();
  const u = await other((await ctx.params).username);
  const after = new URL(req.url).searchParams.get("after");
  const [messages, permission] = await Promise.all([thread(v.id, u.id, { after: after ? new Date(after) : undefined }), canMessage(v, u.id)]);
  return { user: { id: u.id, username: u.username, name: u.name, image: u.image, ...presence(u) }, messages, canMessage: permission };
});
export const POST = handle(async (req: Request, ctx: { params: Promise<{ username: string }> }) => {
  const v = await requireViewer();
  const u = await other((await ctx.params).username);
  const { body: text } = await body(req, z.object({ body: z.string().min(1).max(2000) }));
  const m = await sendMessage(v, u.id, text);
  return { id: m.id, body: m.body, fromMe: true, createdAt: m.createdAt.toISOString(), readAt: null };
});
