import type { Metadata } from "next";
import { BrowseView } from "@/components/store/browse-view";

export const dynamic = "force-dynamic";

export async function generateMetadata({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }): Promise<Metadata> {
  const { q } = await searchParams;
  return { title: q ? `Search: ${q}` : "Search" };
}

export default async function SearchPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const params = await searchParams;
  return <BrowseView params={params} title={params.q ? `Search results for “${params.q}”` : "Search"} basePath="/search" />;
}
