import { NextResponse } from "next/server";
import { handle } from "@/server/api";
import { getFacets } from "@/server/modules/catalog/queries";

export const GET = handle(async () => NextResponse.json(await getFacets(), { headers: { "Cache-Control": "public, max-age=60, stale-while-revalidate=300" } }));
