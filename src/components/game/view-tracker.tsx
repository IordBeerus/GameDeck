"use client";
import { useEffect } from "react";
import { rememberView } from "./recently-viewed";

export function ViewTracker({ gameId, slug }: { gameId: string; slug: string }) {
  useEffect(() => {
    rememberView(slug);
    void fetch(`/api/games/${gameId}/view`, { method: "POST" }).catch(() => {});
  }, [gameId, slug]);
  return null;
}
