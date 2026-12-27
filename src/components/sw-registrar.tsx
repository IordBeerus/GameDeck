"use client";
import { useEffect } from "react";

/** Registers GameDeck's app-shell service worker (caches static assets and artwork for faster, resilient loads). */
export function ServiceWorkerRegistrar() {
  useEffect(() => {
    if (!("serviceWorker" in navigator) || process.env.NODE_ENV !== "production") return;
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  }, []);
  return null;
}
