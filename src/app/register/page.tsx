import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { RegisterForm } from "@/components/auth/auth-forms";
import { getViewer } from "@/server/session";

export const metadata: Metadata = { title: "Create account" };

export default async function RegisterPage() {
  if (await getViewer()) redirect("/library");
  return (
    <div className="flex min-h-[70vh] items-start justify-center bg-[radial-gradient(ellipse_at_top,rgba(80,140,40,0.25),transparent_60%)] px-4 pt-12">
      <div className="w-full max-w-[560px]">
        <h1 className="mb-6 font-[family-name:var(--font-display)] text-[32px] font-bold uppercase tracking-wide text-white">Create your account</h1>
        <div className="rounded-[2px] bg-[#181a21] p-6 shadow-2xl shadow-black/40">
          <Suspense>
            <RegisterForm />
          </Suspense>
        </div>
      </div>
    </div>
  );
}
