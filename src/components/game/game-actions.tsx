"use client";
import * as DM from "@radix-ui/react-dropdown-menu";
import { Check, ChevronDown, FolderPlus, Heart, Library, Star } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import useSWR from "swr";
import { useT, useToast, useViewer } from "@/components/providers";
import { api } from "@/lib/api";
import { cn } from "@/lib/format";

type State = { inLibrary: boolean; favorite: boolean; inWishlist: boolean; collectionIds: string[] };

export function GameActions({ gameId, initial, compact }: { gameId: string; initial: State; compact?: boolean }) {
  const viewer = useViewer();
  const t = useT();
  const toast = useToast();
  const router = useRouter();
  const [state, setState] = useState(initial);
  const [busy, setBusy] = useState<string | null>(null);
  const { data: cols, mutate: refreshCols } = useSWR<{ items: { id: string; name: string; count: number }[] }>(viewer ? "/api/collections" : null);

  const requireAuth = () => {
    if (!viewer) {
      router.push(`/login?next=${encodeURIComponent(location.pathname)}`);
      return false;
    }
    return true;
  };

  const run = async (key: string, fn: () => Promise<unknown>, next: Partial<State>, msg: string) => {
    if (!requireAuth()) return;
    setBusy(key);
    const prev = state;
    setState((s) => ({ ...s, ...next }));
    try {
      await fn();
      toast(msg, "success");
      router.refresh();
    } catch (e) {
      setState(prev);
      toast((e as Error).message, "error");
    } finally {
      setBusy(null);
    }
  };

  const toggleLibrary = () =>
    state.inLibrary
      ? run("lib", () => api("/api/library", { method: "DELETE", body: { gameId } }), { inLibrary: false, favorite: false }, "Removed from your library")
      : run("lib", () => api("/api/library", { body: { gameId } }), { inLibrary: true }, "Added to your library");
  const toggleWishlist = () =>
    state.inWishlist
      ? run("wish", () => api("/api/wishlist", { method: "DELETE", body: { gameId } }), { inWishlist: false }, "Removed from your wishlist")
      : run("wish", () => api("/api/wishlist", { body: { gameId } }), { inWishlist: true }, "Added to your wishlist");
  const toggleFavorite = () =>
    run("fav", () => api(`/api/library/${gameId}`, { method: "PATCH", body: { favorite: !state.favorite } }), { favorite: !state.favorite, inLibrary: true }, state.favorite ? "Removed from favorites" : "Marked as favorite");

  const toggleCollection = async (id: string, member: boolean) => {
    try {
      await api(`/api/collections/${id}/games`, { body: { gameId, member } });
      setState((s) => ({ ...s, inLibrary: true, collectionIds: member ? [...s.collectionIds, id] : s.collectionIds.filter((c) => c !== id) }));
      void refreshCols();
    } catch (e) {
      toast((e as Error).message, "error");
    }
  };
  const newCollection = async () => {
    const name = window.prompt("Name your new collection");
    if (!name?.trim()) return;
    try {
      const c = await api<{ id: string }>("/api/collections", { body: { name } });
      await toggleCollection(c.id, true);
      toast(`Added to “${name.trim()}”`, "success");
    } catch (e) {
      toast((e as Error).message, "error");
    }
  };

  const btn = (on: boolean) => cn("gd-btn", on ? "gd-btn-blue" : "gd-btn-soft", compact && "min-h-[30px] px-3 text-[13px]");
  return (
    <div className="flex flex-wrap gap-2">
      <button onClick={toggleLibrary} disabled={busy === "lib"} aria-pressed={state.inLibrary} className={btn(state.inLibrary)}>
        {state.inLibrary ? <Check className="h-4 w-4" /> : <Library className="h-4 w-4" />} {state.inLibrary ? t("inLibrary") : t("addToLibrary")}
      </button>
      <button onClick={toggleWishlist} disabled={busy === "wish"} aria-pressed={state.inWishlist} className={btn(state.inWishlist)}>
        <Heart className={cn("h-4 w-4", state.inWishlist && "fill-current")} /> {state.inWishlist ? t("onWishlist") : t("addToWishlist")}
      </button>
      <button onClick={toggleFavorite} disabled={busy === "fav"} aria-pressed={state.favorite} className={btn(state.favorite)} title={t("favorite")}>
        <Star className={cn("h-4 w-4", state.favorite && "fill-current")} /> {compact ? "" : t("favorite")}
      </button>
      {viewer && (
        <DM.Root modal={false}>
          <DM.Trigger className={btn(state.collectionIds.length > 0)} aria-label="Add to collection">
            <FolderPlus className="h-4 w-4" /> {compact ? "" : "Collections"} <ChevronDown className="h-3 w-3" />
          </DM.Trigger>
          <DM.Portal>
            <DM.Content align="start" sideOffset={4} className="z-[90] min-w-[220px] rounded-sm bg-[#3d4450] py-1.5 text-[13px] shadow-xl shadow-black/60">
              {(cols?.items ?? []).map((c) => {
                const member = state.collectionIds.includes(c.id);
                return (
                  <DM.CheckboxItem
                    key={c.id}
                    checked={member}
                    onCheckedChange={(v) => toggleCollection(c.id, !!v)}
                    onSelect={(e) => e.preventDefault()}
                    className="flex cursor-pointer items-center gap-2 px-3 py-1.5 text-[#dcdedf] outline-none data-[highlighted]:bg-[#dcdedf] data-[highlighted]:text-[#171a21]"
                  >
                    <span className="flex h-4 w-4 items-center justify-center rounded-[2px] border border-current">{member && <Check className="h-3 w-3" />}</span>
                    {c.name}
                  </DM.CheckboxItem>
                );
              })}
              {!cols?.items.length && <div className="px-3 py-1.5 text-[12px] text-[#b0b6bd]">No collections yet.</div>}
              <DM.Separator className="my-1 h-px bg-white/10" />
              <DM.Item onSelect={newCollection} className="cursor-pointer px-3 py-1.5 text-[#dcdedf] outline-none data-[highlighted]:bg-[#dcdedf] data-[highlighted]:text-[#171a21]">
                + New collection…
              </DM.Item>
            </DM.Content>
          </DM.Portal>
        </DM.Root>
      )}
    </div>
  );
}
