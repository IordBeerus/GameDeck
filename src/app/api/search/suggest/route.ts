import { NextResponse } from "next/server";
import { handle } from "@/server/api";
import { suggest } from "@/server/modules/catalog/queries";

export const GET = handle(async (req: Request) => {
  const q = new URL(req.url).searchParams.get("q") ?? "";
  return NextResponse.json(await suggest(q), { headers: { "Cache-Control": "public, max-age=20" } });
});
