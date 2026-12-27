import Image from "@/components/ui/smart-image";
import { cn, PLATFORM_LABEL } from "@/lib/format";

function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** Original generated cover used when a game has no licensed artwork. */
export function GeneratedCover({ title, slug, platform, className, variant = "capsule" }: { title: string; slug: string; platform: string; className?: string; variant?: "capsule" | "portrait" | "hero" }) {
  const h = hash(slug);
  const hue = h % 360;
  const hue2 = (hue + 40 + (h % 80)) % 360;
  const pattern = h % 3;
  const bg =
    pattern === 0
      ? `radial-gradient(circle at 20% 20%, hsla(${hue2},80%,60%,.35), transparent 45%), linear-gradient(135deg, hsl(${hue},55%,22%), hsl(${hue2},60%,12%))`
      : pattern === 1
        ? `repeating-linear-gradient(45deg, hsla(${hue2},70%,55%,.08) 0 10px, transparent 10px 20px), linear-gradient(160deg, hsl(${hue},50%,25%), hsl(${hue2},55%,10%))`
        : `linear-gradient(0deg, hsla(${hue2},70%,50%,.25) 1px, transparent 1px) 0 0/100% 14px, linear-gradient(200deg, hsl(${hue},60%,24%), hsl(${hue2},50%,9%))`;
  return (
    <div className={cn("relative flex h-full w-full items-end overflow-hidden", className)} style={{ background: bg }} role="img" aria-label={`${title} cover (generated)`}>
      <span className="absolute right-2 top-2 rounded-sm bg-black/40 px-1.5 py-0.5 text-[10px] uppercase tracking-widest text-white/70">{PLATFORM_LABEL[platform] ?? platform}</span>
      <span
        className={cn("w-full p-3 font-[family-name:var(--font-display)] font-bold leading-tight text-white drop-shadow-[0_2px_6px_rgba(0,0,0,.6)]", variant === "hero" ? "text-4xl md:text-6xl" : variant === "portrait" ? "text-2xl" : "text-xl")}
      >
        {title}
      </span>
    </div>
  );
}

export function GameArt({
  src,
  title,
  slug,
  platform,
  className,
  sizes = "(max-width: 768px) 50vw, 300px",
  priority,
  variant,
}: {
  src: string | null | undefined;
  title: string;
  slug: string;
  platform: string;
  className?: string;
  sizes?: string;
  priority?: boolean;
  variant?: "capsule" | "portrait" | "hero";
}) {
  if (!src) return <GeneratedCover title={title} slug={slug} platform={platform} className={className} variant={variant} />;
  const pixel = platform !== "web" && src.startsWith("/media/captures/");
  return (
    <div className={cn("relative h-full w-full overflow-hidden bg-black", className)}>
      <Image
        src={src}
        alt={`${title} screenshot`}
        fill
        sizes={sizes}
        priority={priority}
        className={cn("object-cover", pixel && "gd-pixel")}
        fallback={<GeneratedCover title={title} slug={slug} platform={platform} variant={variant} />}
      />
    </div>
  );
}
