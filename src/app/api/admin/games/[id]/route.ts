import { z } from "zod";
import { body, handle } from "@/server/api";
import { updateGameMetadata } from "@/server/modules/admin";
import { requireAdmin } from "@/server/session";

const launchSchema = z.union([
  z.object({ type: z.literal("html5"), ref: z.string().min(1), path: z.string(), entry: z.string().min(1) }),
  z.object({ type: z.literal("rom"), system: z.enum(["nes", "gb", "gbc"]), source: z.literal("repo"), ref: z.string().min(1), path: z.string().min(1) }),
  z.object({ type: z.literal("rom"), system: z.enum(["nes", "gb", "gbc"]), source: z.literal("release"), tag: z.string().min(1), asset: z.string().min(1), url: z.string().url().optional() }),
]);

export const PATCH = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  await requireAdmin();
  const patch = await body(
    req,
    z.object({
      title: z.string().min(1).max(80).optional(),
      shortDescription: z.string().max(300).optional(),
      developer: z.string().min(1).max(80).optional(),
      featuredRank: z.number().int().min(1).max(99).nullable().optional(),
      genres: z.array(z.string().max(40)).max(6).optional(),
      tags: z.array(z.string().max(40)).max(16).optional(),
      controls: z.array(z.object({ action: z.string().max(60), keys: z.string().max(80) })).max(20).optional(),
      licenseNote: z.string().max(1000).optional(),
      adapter: z.enum(["html5-static", "unity-webgl", "nes-jsnes", "gb-wasmboy", "none"]).optional(),
      launchConfig: launchSchema.nullable().optional(),
      unlock: z.boolean().optional(),
    }),
  );
  return updateGameMetadata((await ctx.params).id, patch);
});
