import { BarChart3, Flag, Inbox, RefreshCw, Shield } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { EmptyState, PageContainer } from "@/components/ui/misc";
import { getViewer } from "@/server/session";

export const metadata: Metadata = { title: { default: "Admin", template: "%s · Admin · GameDeck" } };
export const dynamic = "force-dynamic";

const NAV = [
  { href: "/admin", label: "Overview", icon: BarChart3 },
  { href: "/admin/review", label: "Games & review queue", icon: Inbox },
  { href: "/admin/jobs", label: "Sync jobs", icon: RefreshCw },
  { href: "/admin/reports", label: "Community reports", icon: Flag },
];

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const viewer = await getViewer();
  if (!viewer) redirect("/login?next=/admin");
  if (viewer.role !== "admin") {
    return (
      <PageContainer className="pt-10">
        <EmptyState title="Administrators only" icon={<Shield className="h-10 w-10" />}>
          Your account doesn&apos;t have administrator access. Run <code className="gd-kbd">npm run admin:promote -- you@example.com</code> on the server to grant it.
        </EmptyState>
      </PageContainer>
    );
  }
  return (
    <div className="mx-auto flex max-w-[1500px] flex-col gap-5 px-3 pt-6 sm:px-5 md:flex-row">
      <aside className="shrink-0 md:w-[220px]" aria-label="Admin">
        <div className="mb-3 flex items-center gap-2 text-[13px] font-bold uppercase tracking-wider text-[#f0c040]"><Shield className="h-4 w-4" /> Admin</div>
        <nav className="flex gap-1 overflow-x-auto md:flex-col">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} className="flex shrink-0 items-center gap-2 rounded-[2px] px-3 py-2 text-[14px] text-[#c7d5e0] hover:bg-white/5 hover:text-white">
              <n.icon className="h-4 w-4" /> {n.label}
            </Link>
          ))}
        </nav>
      </aside>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
