"use client";
import * as DM from "@radix-ui/react-dropdown-menu";
import { MoreHorizontal } from "lucide-react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/providers";
import { api } from "@/lib/api";

export function LibraryGameManage({ gameId, favorite, hidden, updateAvailable }: { gameId: string; favorite: boolean; hidden: boolean; updateAvailable: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const patch = async (body: Record<string, boolean>, msg: string) => {
    try {
      await api(`/api/library/${gameId}`, { method: "PATCH", body });
      toast(msg, "success");
      router.refresh();
    } catch (e) {
      toast((e as Error).message, "error");
    }
  };
  const item = "cursor-pointer px-4 py-1.5 text-[13px] text-[#dcdedf] outline-none data-[highlighted]:bg-[#dcdedf] data-[highlighted]:text-[#171a21]";
  return (
    <DM.Root modal={false}>
      <DM.Trigger className="gd-btn gd-btn-dark min-h-[32px] px-2" aria-label="Manage game"><MoreHorizontal className="h-4 w-4" /></DM.Trigger>
      <DM.Portal>
        <DM.Content align="end" sideOffset={4} className="z-[90] min-w-[220px] rounded-sm bg-[#3d4450] py-1.5 shadow-xl shadow-black/60">
          <DM.Item className={item} onSelect={() => patch({ favorite: !favorite }, favorite ? "Removed from favorites" : "Added to favorites")}>{favorite ? "Remove from favorites" : "Add to favorites"}</DM.Item>
          {updateAvailable && <DM.Item className={item} onSelect={() => patch({ acknowledgeUpdate: true }, "Marked update as seen")}>Mark update as seen</DM.Item>}
          <DM.Item className={item} onSelect={() => patch({ hidden: !hidden }, hidden ? "Game unhidden" : "Game hidden from your library list")}>{hidden ? "Unhide game" : "Hide this game"}</DM.Item>
          <DM.Separator className="my-1 h-px bg-white/10" />
          <DM.Item
            className={item}
            onSelect={async () => {
              if (!confirm("Remove this game from your library? Your playtime history stays in your play sessions.")) return;
              await api("/api/library", { method: "DELETE", body: { gameId } });
              toast("Removed from your library", "success");
              router.push("/library");
              router.refresh();
            }}
          >
            Remove from library
          </DM.Item>
        </DM.Content>
      </DM.Portal>
    </DM.Root>
  );
}
