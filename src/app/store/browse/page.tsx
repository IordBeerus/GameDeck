import type { Metadata } from "next";
import { BrowseView } from "@/components/store/browse-view";

export const metadata: Metadata = { title: "Browse games" };
export const dynamic = "force-dynamic";

export default async function BrowsePage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const params = await searchParams;
  return <BrowseView params={params} title="All games" basePath="/store/browse" />;
}
