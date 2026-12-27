import { body, handle } from "@/server/api";
import { profileSchema, updateProfile } from "@/server/modules/settings";
import { requireViewer } from "@/server/session";

export const PATCH = handle(async (req: Request) => {
  const v = await requireViewer();
  const u = await updateProfile(v.id, await body(req, profileSchema));
  return { name: u.name, bio: u.bio, image: u.image };
});
