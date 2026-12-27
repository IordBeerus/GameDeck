"use client";
import { Check, MessageSquare, Pencil, UserCheck, UserMinus, UserPlus, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ReportButton } from "@/components/community/report-button";
import { useToast, useViewer } from "@/components/providers";
import { api } from "@/lib/api";

export function ProfileActions({ user, relationship, requestId, canMessage }: { user: { id: string; username: string; name: string }; relationship: "self" | "friends" | "incoming" | "outgoing" | "none"; requestId: string | null; canMessage: boolean }) {
  const viewer = useViewer();
  const toast = useToast();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<unknown>, msg: string) => {
    setBusy(true);
    try {
      await fn();
      toast(msg, "success");
      router.refresh();
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(false);
    }
  };
  if (!viewer) return <Link href={`/login?next=/profile/${user.username}`} className="gd-btn gd-btn-soft">Sign in to add friend</Link>;
  if (relationship === "self") return <Link href="/settings?tab=profile" className="gd-btn gd-btn-dark"><Pencil className="h-4 w-4" /> Edit profile</Link>;
  return (
    <div className="flex flex-wrap items-center gap-2">
      {relationship === "none" && <button disabled={busy} onClick={() => run(() => api("/api/friends", { body: { username: user.username } }), "Friend request sent")} className="gd-btn gd-btn-blue"><UserPlus className="h-4 w-4" /> Add friend</button>}
      {relationship === "outgoing" && <button disabled={busy} onClick={() => requestId && run(() => api(`/api/friends/requests/${requestId}`, { body: { action: "cancel" } }), "Request cancelled")} className="gd-btn gd-btn-dark">Request sent · Cancel</button>}
      {relationship === "incoming" && requestId && (
        <>
          <button disabled={busy} onClick={() => run(() => api(`/api/friends/requests/${requestId}`, { body: { action: "accept" } }), `You and ${user.name} are now friends`)} className="gd-btn gd-btn-green"><Check className="h-4 w-4" /> Accept request</button>
          <button disabled={busy} onClick={() => run(() => api(`/api/friends/requests/${requestId}`, { body: { action: "decline" } }), "Request declined")} className="gd-btn gd-btn-dark"><X className="h-4 w-4" /> Decline</button>
        </>
      )}
      {relationship === "friends" && (
        <>
          <span className="gd-btn gd-btn-soft cursor-default"><UserCheck className="h-4 w-4" /> Friends</span>
          <button disabled={busy} onClick={() => confirm(`Remove ${user.name} from friends?`) && run(() => api(`/api/friends/${user.id}`, { method: "DELETE" }), "Friend removed")} className="gd-btn gd-btn-dark" aria-label="Remove friend"><UserMinus className="h-4 w-4" /></button>
        </>
      )}
      {canMessage && <Link href={`/messages/${user.username}`} className="gd-btn gd-btn-dark"><MessageSquare className="h-4 w-4" /> Message</Link>}
      <ReportButton targetType="user" targetId={user.id} label="Report" />
    </div>
  );
}
