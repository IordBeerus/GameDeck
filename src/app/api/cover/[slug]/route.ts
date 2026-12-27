import { and, eq } from "drizzle-orm";
import { db, schema } from "@/server/db";
import { PLATFORM_LABEL } from "@/lib/format";

function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Original generated cover art (SVG) for games without licensed artwork. ?variant=portrait|capsule */
export async function GET(req: Request, ctx: { params: Promise<{ slug: string }> }) {
  const slug = (await ctx.params).slug.replace(/\.svg$/, "");
  const g = await db.query.game.findFirst({ where: and(eq(schema.game.slug, slug), eq(schema.game.status, "approved")) });
  if (!g) return new Response("Not found", { status: 404 });
  const portrait = new URL(req.url).searchParams.get("variant") === "portrait";
  const [w, h] = portrait ? [600, 900] : [920, 430];
  const hv = hash(slug);
  const hue = hv % 360;
  const hue2 = (hue + 40 + (hv % 80)) % 360;
  const words = g.title.split(/\s+/);
  const lines: string[] = [];
  for (const word of words) {
    const last = lines[lines.length - 1];
    if (last && (last + " " + word).length <= (portrait ? 12 : 20)) lines[lines.length - 1] = `${last} ${word}`;
    else lines.push(word);
  }
  const size = portrait ? 74 : 64;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
<defs><linearGradient id="b" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="hsl(${hue},55%,24%)"/><stop offset="1" stop-color="hsl(${hue2},60%,9%)"/></linearGradient>
<pattern id="p" width="24" height="24" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="12" height="24" fill="hsla(${hue2},70%,60%,0.06)"/></pattern></defs>
<rect width="100%" height="100%" fill="url(#b)"/><rect width="100%" height="100%" fill="url(#p)"/>
<circle cx="${w * 0.8}" cy="${h * 0.2}" r="${h * 0.45}" fill="hsla(${hue2},80%,60%,0.15)"/>
<text x="40" y="${h - 50 - (lines.length - 1) * size * 1.05}" font-family="Trebuchet MS, Arial, sans-serif" font-weight="700" font-size="${size}" fill="#fff">${lines
    .map((l, i) => `<tspan x="40" dy="${i ? size * 1.05 : 0}">${esc(l)}</tspan>`)
    .join("")}</text>
<text x="${w - 40}" y="56" text-anchor="end" font-family="Arial, sans-serif" font-size="22" letter-spacing="4" fill="rgba(255,255,255,0.7)">${esc((PLATFORM_LABEL[g.platform] ?? g.platform).toUpperCase())}</text>
</svg>`;
  return new Response(svg, { headers: { "Content-Type": "image/svg+xml", "Cache-Control": "public, max-age=86400", "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'" } });
}
