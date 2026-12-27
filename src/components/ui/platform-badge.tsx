import { Gamepad2, Globe, Monitor } from "lucide-react";
import { cn, PLATFORM_LABEL } from "@/lib/format";

export function PlatformBadge({ platform, playable, className }: { platform: string; playable: boolean; className?: string }) {
  const Icon = platform === "web" ? Globe : platform === "nes" ? Monitor : Gamepad2;
  return (
    <span className={cn("inline-flex items-center gap-1 text-[11px]", playable ? "text-gd-text" : "text-gd-dim", className)} title={playable ? `Plays in your browser (${PLATFORM_LABEL[platform]})` : "No compatible browser build"}>
      <Icon className="h-3.5 w-3.5" aria-hidden />
      {PLATFORM_LABEL[platform] ?? platform}
    </span>
  );
}
