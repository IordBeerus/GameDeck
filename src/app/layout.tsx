import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import { Providers, type ClientViewer } from "@/components/providers";
import { TopNav } from "@/components/nav/top-nav";
import { Footer } from "@/components/nav/footer";
import { ServiceWorkerRegistrar } from "@/components/sw-registrar";
import { getViewer, getViewerSettings } from "@/server/session";
import { DEFAULT_SETTINGS, toClientSettings, type ClientSettings } from "@/server/modules/settings";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "GameDeck — Open-source browser games", template: "%s · GameDeck" },
  description: "Discover, collect and play open-source HTML5 and retro homebrew games from GitHub, right in your browser.",
  applicationName: "GameDeck",
  icons: { icon: "/icon.svg" },
  manifest: "/manifest.webmanifest",
};

export const viewport: Viewport = { themeColor: "#171a21", width: "device-width", initialScale: 1 };

async function resolveSettings(viewerId: string | null): Promise<ClientSettings> {
  if (viewerId) return toClientSettings(await getViewerSettings(viewerId));
  const raw = (await cookies()).get("gd_prefs")?.value;
  const base = toClientSettings(null);
  if (!raw) return base;
  try {
    const parsed = JSON.parse(decodeURIComponent(raw));
    return { ...base, ...parsed, playerPrefs: { ...DEFAULT_SETTINGS.playerPrefs, ...(parsed.playerPrefs ?? {}) } };
  } catch {
    return base;
  }
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const viewer = await getViewer();
  const settings = await resolveSettings(viewer?.id ?? null);
  const clientViewer: ClientViewer = viewer ? { id: viewer.id, username: viewer.username, name: viewer.name, image: viewer.image, role: viewer.role } : null;
  return (
    <html
      lang={settings.language}
      data-theme={settings.theme}
      data-density={settings.density}
      data-motion={settings.reducedMotion === "on" ? "reduce" : settings.reducedMotion === "off" ? "full" : "system"}
      data-underline={String(settings.underlineLinks)}
      style={{ ["--gd-font-scale" as string]: String(settings.fontScale / 100) }}
    >
      <body className="flex min-h-screen flex-col antialiased">
        <a href="#main" className="sr-only-focusable fixed left-2 top-2 z-[200] rounded-sm bg-gd-link px-3 py-2 text-black">
          Skip to content
        </a>
        <Providers viewer={clientViewer} initialSettings={settings}>
          <TopNav />
          <main id="main" className="flex-1">
            {children}
          </main>
          <Footer />
          <ServiceWorkerRegistrar />
        </Providers>
      </body>
    </html>
  );
}
