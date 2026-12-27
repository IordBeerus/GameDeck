import { handle } from "@/server/api";
import { conversations } from "@/server/modules/social";
import { requireViewer } from "@/server/session";

export const GET = handle(async () => ({ items: await conversations((await requireViewer()).id) }));
