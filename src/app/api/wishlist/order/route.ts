import { z } from "zod";
import { body, handle } from "@/server/api";
import { reorderWishlist } from "@/server/modules/library";
import { requireViewer } from "@/server/session";

export const PUT = handle(async (req: Request) => reorderWishlist((await requireViewer()).id, (await body(req, z.object({ gameIds: z.array(z.string()).max(500) }))).gameIds));
