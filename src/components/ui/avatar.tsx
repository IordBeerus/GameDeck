import { cn } from "@/lib/format";

const COLORS = ["#2f6f9f", "#7a4f9a", "#3f7f4f", "#9a5b2f", "#2f7f7a", "#8f3f5a", "#5a6f2f", "#3f4f9a"];

function hash(s: string) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

export function Avatar({ user, size = 32, online, playing, className }: { user: { username: string; name: string; image?: string | null }; size?: number; online?: boolean; playing?: boolean; className?: string }) {
  const ring = playing ? "ring-2 ring-[#90ba3c]" : online ? "ring-2 ring-[#57cbde]" : online === false ? "ring-2 ring-[#6a6a6a]" : "";
  const img = user.image && user.image.startsWith("/media/") ? user.image : null;
  const initials = (user.name || user.username).trim().split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase();
  return (
    <span className={cn("relative inline-flex shrink-0 overflow-hidden rounded-[2px]", ring, className)} style={{ width: size, height: size }}>
      {img ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={img} alt="" width={size} height={size} className="h-full w-full object-cover" loading="lazy" />
      ) : (
        <span aria-hidden className="flex h-full w-full items-center justify-center font-bold text-white/90" style={{ background: `linear-gradient(135deg, ${COLORS[hash(user.username) % COLORS.length]}, #111a24)`, fontSize: size * 0.38 }}>
          {initials}
        </span>
      )}
    </span>
  );
}
