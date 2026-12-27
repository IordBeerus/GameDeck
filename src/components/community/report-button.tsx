"use client";
import { Flag } from "lucide-react";
import { useState } from "react";
import { Dialog } from "@/components/ui/dialog";
import { useToast, useViewer } from "@/components/providers";
import { api } from "@/lib/api";

const REASONS = ["Spam or advertising", "Harassment or hate", "Off-topic", "Spoilers without warning", "Inappropriate content", "Other"];

export function ReportButton({ targetType, targetId, label = "Report" }: { targetType: "review" | "discussion" | "reply" | "screenshot" | "user" | "message"; targetId: string; label?: string }) {
  const viewer = useViewer();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState(REASONS[0]);
  const [details, setDetails] = useState("");
  const [busy, setBusy] = useState(false);
  if (!viewer) return null;
  return (
    <Dialog
      open={open}
      onOpenChange={setOpen}
      title="Report content"
      description="Reports are reviewed by GameDeck moderators. The author isn't told who reported them."
      trigger={
        <button className="inline-flex items-center gap-1 text-[11px] text-gd-dim hover:text-white" aria-label={`${label} this ${targetType}`}>
          <Flag className="h-3 w-3" /> {label}
        </button>
      }
    >
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          try {
            const r = await api<{ duplicate: boolean }>("/api/reports", { body: { targetType, targetId, reason, details } });
            toast(r.duplicate ? "You've already reported this." : "Thanks — a moderator will take a look.", "success");
            setOpen(false);
          } catch (err) {
            toast((err as Error).message, "error");
          } finally {
            setBusy(false);
          }
        }}
        className="space-y-4"
      >
        <fieldset className="space-y-1.5">
          <legend className="gd-label">Reason</legend>
          {REASONS.map((r) => (
            <label key={r} className="flex cursor-pointer items-center gap-2 text-sm text-gd-text">
              <input type="radio" name="reason" value={r} checked={reason === r} onChange={() => setReason(r)} className="accent-[#66c0f4]" /> {r}
            </label>
          ))}
        </fieldset>
        <label className="block">
          <span className="gd-label">Details (optional)</span>
          <textarea value={details} onChange={(e) => setDetails(e.target.value)} maxLength={1000} rows={3} className="gd-input" />
        </label>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={() => setOpen(false)} className="gd-btn gd-btn-dark">Cancel</button>
          <button disabled={busy} className="gd-btn gd-btn-blue">Submit report</button>
        </div>
      </form>
    </Dialog>
  );
}
