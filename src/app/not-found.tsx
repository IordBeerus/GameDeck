import Link from "next/link";
import { PageContainer } from "@/components/ui/misc";

export default function NotFound() {
  return (
    <PageContainer className="flex min-h-[60vh] flex-col items-center justify-center text-center">
      <p className="font-[family-name:var(--font-display)] text-[64px] font-bold text-white/10">404</p>
      <h1 className="text-[22px] text-white">We couldn&apos;t find that page</h1>
      <p className="mt-1 text-[14px] text-gd-muted">The game or page may have been removed, or the link is wrong.</p>
      <div className="mt-5 flex gap-2"><Link href="/" className="gd-btn gd-btn-blue">Go to the store</Link><Link href="/search" className="gd-btn gd-btn-dark">Search games</Link></div>
    </PageContainer>
  );
}
