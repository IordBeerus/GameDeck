import type { Metadata } from "next";
import { Suspense } from "react";
import { StoreNav } from "@/components/nav/store-nav";
import { PageContainer } from "@/components/ui/misc";
import { DiscoveryQueue } from "@/components/store/discovery-queue";

export const metadata: Metadata = { title: "Discovery Queue" };

export default function QueuePage() {
  return (
    <div>
      <Suspense>
        <StoreNav />
      </Suspense>
      <PageContainer>
        <DiscoveryQueue />
      </PageContainer>
    </div>
  );
}
