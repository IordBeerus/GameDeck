import { body, handle } from "@/server/api";
import { settingsSchema, toClientSettings, updateSettings } from "@/server/modules/settings";
import { getViewerSettings, requireViewer } from "@/server/session";

export const GET = handle(async () => toClientSettings(await getViewerSettings((await requireViewer()).id)));
export const PATCH = handle(async (req: Request) => updateSettings((await requireViewer()).id, await body(req, settingsSchema)));
