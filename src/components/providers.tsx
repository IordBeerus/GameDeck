"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { SWRConfig } from "swr";
import { api, fetcher } from "@/lib/api";
import { translator, type TKey } from "@/lib/i18n";
import type { ClientSettings } from "@/server/modules/settings";

export type ClientViewer = { id: string; username: string; name: string; image: string | null; role: string } | null;

const ViewerCtx = createContext<ClientViewer>(null);
const SettingsCtx = createContext<{ settings: ClientSettings; update: (patch: Partial<ClientSettings>) => Promise<void>; t: (k: TKey) => string } | null>(null);
type Toast = { id: number; message: string; tone: "info" | "success" | "error" };
const ToastCtx = createContext<(message: string, tone?: Toast["tone"]) => void>(() => {});

export const useViewer = () => useContext(ViewerCtx);
export const useSettings = () => useContext(SettingsCtx)!;
export const useToast = () => useContext(ToastCtx);
export const useT = () => useContext(SettingsCtx)!.t;

const GUEST_KEYS = ["theme", "density", "reducedMotion", "fontScale", "language", "underlineLinks", "hoverPreviews", "masterVolume", "muteInBackground", "defaultLibraryView", "playerPrefs"] as const;

export function applySettingsToDocument(s: ClientSettings) {
  const html = document.documentElement;
  html.dataset.theme = s.theme;
  html.dataset.density = s.density;
  html.dataset.motion = s.reducedMotion === "on" ? "reduce" : s.reducedMotion === "off" ? "full" : "system";
  html.dataset.underline = String(s.underlineLinks);
  html.style.setProperty("--gd-font-scale", String(s.fontScale / 100));
  html.lang = s.language;
}

export function Providers({ viewer, initialSettings, children }: { viewer: ClientViewer; initialSettings: ClientSettings; children: React.ReactNode }) {
  const [settings, setSettings] = useState(initialSettings);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const counter = useRef(0);

  const toast = useCallback((message: string, tone: Toast["tone"] = "info") => {
    const id = ++counter.current;
    setToasts((t) => [...t, { id, message, tone }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4200);
  }, []);

  const update = useCallback(
    async (patch: Partial<ClientSettings>) => {
      const next = { ...settings, ...patch } as ClientSettings;
      setSettings(next);
      applySettingsToDocument(next);
      if (viewer) {
        await api("/api/settings", { method: "PATCH", body: patch });
      } else {
        const guest = Object.fromEntries(GUEST_KEYS.map((k) => [k, next[k]]));
        document.cookie = `gd_prefs=${encodeURIComponent(JSON.stringify(guest))}; path=/; max-age=31536000; samesite=lax`;
      }
    },
    [settings, viewer],
  );

  useEffect(() => {
    applySettingsToDocument(settings);
  }, [settings]);
  // Marks the document as interactive (used by end-to-end tests to avoid clicking before hydration).
  useEffect(() => {
    document.documentElement.dataset.hydrated = "1";
  }, []);

  const settingsValue = useMemo(() => ({ settings, update, t: translator(settings.language) }), [settings, update]);

  return (
    <ViewerCtx.Provider value={viewer}>
      <SettingsCtx.Provider value={settingsValue}>
        <ToastCtx.Provider value={toast}>
          <SWRConfig value={{ fetcher, revalidateOnFocus: true, dedupingInterval: 4000 }}>{children}</SWRConfig>
          <div aria-live="polite" role="status" className="pointer-events-none fixed bottom-4 right-4 z-[100] flex flex-col gap-2">
            {toasts.map((t) => (
              <div
                key={t.id}
                className={`pointer-events-auto max-w-sm rounded-sm px-4 py-3 text-sm shadow-xl shadow-black/50 ${
                  t.tone === "error" ? "bg-[#4a1d12] text-[#ffd0c2]" : t.tone === "success" ? "bg-[#2a3f1a] text-[#d2efa9]" : "bg-[#23384d] text-white"
                }`}
              >
                {t.message}
              </div>
            ))}
          </div>
        </ToastCtx.Provider>
      </SettingsCtx.Provider>
    </ViewerCtx.Provider>
  );
}
