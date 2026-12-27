import { z } from "zod";
import { body, handle } from "@/server/api";
import { env } from "@/server/env";
import { getSetting, setSetting } from "@/server/modules/catalog/discovery";
import { requireAdmin } from "@/server/session";

async function current() {
  return {
    enabled: await getSetting<boolean>("schedule.enabled", env.syncScheduleEnabled),
    discoverEveryHours: await getSetting<number>("schedule.discoverEveryHours", env.syncDiscoverEveryHours),
    refreshEveryHours: await getSetting<number>("schedule.refreshEveryHours", env.syncRefreshEveryHours),
    lastEnqueued: await getSetting<Record<string, string>>("schedule.lastEnqueued", {}),
    worker: await getSetting<{ at: string; workerId: string } | null>("worker.heartbeat", null),
    lastDiscovery: await getSetting<{ at: string; stats: Record<string, number> } | null>("discovery.lastRun", null),
    githubToken: !!env.githubToken,
  };
}

export const GET = handle(async () => {
  await requireAdmin();
  return current();
});
export const PUT = handle(async (req: Request) => {
  await requireAdmin();
  const s = await body(req, z.object({ enabled: z.boolean(), discoverEveryHours: z.number().min(1).max(24 * 30), refreshEveryHours: z.number().min(1).max(24 * 30) }));
  await setSetting("schedule.enabled", s.enabled);
  await setSetting("schedule.discoverEveryHours", s.discoverEveryHours);
  await setSetting("schedule.refreshEveryHours", s.refreshEveryHours);
  return current();
});
