import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { LoginForm } from "@/components/auth/auth-forms";
import { getViewer } from "@/server/session";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  if (await getViewer()) redirect((await searchParams).next?.startsWith("/") ? (await searchParams).next! : "/");
  return (
    <div className="flex min-h-[70vh] items-start justify-center bg-[radial-gradient(ellipse_at_top,rgba(50,110,170,0.3),transparent_60%)] px-4 pt-16">
      <div className="w-full max-w-[440px]">
        <h1 className="mb-6 font-[family-name:var(--font-display)] text-[32px] font-bold uppercase tracking-wide text-white">Sign in</h1>
        <div className="rounded-[2px] bg-[#181a21] p-6 shadow-2xl shadow-black/40">
          <Suspense>
            <LoginForm />
          </Suspense>
        </div>
        <p className="mt-4 text-center text-[12px] text-gd-dim">You can browse the store and play games without an account. Signing in saves your library, playtime and wishlist.</p>
      </div>
    </div>
  );
}
