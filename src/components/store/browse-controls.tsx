"use client";
import { Search } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { pushRecent } from "@/components/nav/search-box";

export function SortSelect({ value, options }: { value: string; options: { value: string; label: string }[] }) {
  const router = useRouter();
  const params = useSearchParams();
  return (
    <label className="flex items-center gap-2 text-[12px] text-gd-muted">
      Sort by
      <select
        value={value}
        onChange={(e) => {
          const next = new URLSearchParams(params.toString());
          next.set("sort", e.target.value);
          next.delete("page");
          router.push(`?${next.toString()}`);
        }}
        className="rounded-[2px] border border-[#2a3542] bg-[#1b2838] px-2 py-1 text-[13px] text-white focus:border-gd-link"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

/** Debounced in-page search refinement for the browse/search results. */
export function SearchRefine({ defaultValue, basePath, params }: { defaultValue: string; basePath: string; params: Record<string, string | undefined> }) {
  const router = useRouter();
  const [q, setQ] = useState(defaultValue);
  useEffect(() => {
    setQ(defaultValue);
  }, [defaultValue]);
  useEffect(() => {
    if (q === defaultValue) return;
    const timer = setTimeout(() => {
      const next = new URLSearchParams();
      for (const [k, v] of Object.entries(params)) if (v && k !== "q" && k !== "page") next.set(k, v);
      if (q.trim()) next.set("q", q.trim());
      router.replace(`${basePath}?${next.toString()}`);
    }, 350);
    return () => clearTimeout(timer);
  }, [q, defaultValue, basePath, params, router]);
  return (
    <form
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        pushRecent(q);
      }}
      className="gd-panel flex items-center gap-2 rounded-[2px] p-2"
    >
      <Search className="h-4 w-4 text-gd-dim" aria-hidden />
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name, developer or tag" aria-label="Search the catalog" className="w-full bg-transparent text-[13px] text-white placeholder:text-gd-dim focus:outline-none" />
    </form>
  );
}
