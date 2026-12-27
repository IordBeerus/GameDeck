"use client";
import Link from "next/link";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="mx-auto flex min-h-[60vh] max-w-lg flex-col items-center justify-center px-4 text-center">
      <h1 className="text-[22px] text-white">Something went wrong</h1>
      <p className="mt-1 text-[14px] text-gd-muted">An unexpected error occurred while loading this page.{error.digest ? ` (Reference ${error.digest})` : ""}</p>
      <div className="mt-5 flex gap-2"><button onClick={reset} className="gd-btn gd-btn-blue">Try again</button><Link href="/" className="gd-btn gd-btn-dark">Go to the store</Link></div>
    </div>
  );
}
