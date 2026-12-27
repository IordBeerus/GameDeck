"use client";
import { Accessibility, Bell, Gamepad2, HardDrive, Library, Lock, Palette, User, Volume2, KeyRound } from "lucide-react";
import { DateText, TimeAgo } from "@/components/ui/time";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Avatar } from "@/components/ui/avatar";
import { useSettings, useToast, useViewer } from "@/components/providers";
import { api } from "@/lib/api";
import { authClient } from "@/lib/auth-client";
import { cn, formatBytes, formatDate } from "@/lib/format";
import type { ClientSettings } from "@/server/modules/settings";

type Profile = {
  email: string;
  username: string;
  name: string;
  bio: string;
  image: string | null;
  profileVisibility: string;
  libraryVisibility: string;
  showCurrentlyPlaying: boolean;
  allowMessagesFrom: string;
  createdAt: string;
} | null;

const TABS = [
  { id: "account", label: "Account", icon: KeyRound, auth: true },
  { id: "profile", label: "Profile", icon: User, auth: true },
  { id: "privacy", label: "Privacy", icon: Lock, auth: true },
  { id: "appearance", label: "Appearance", icon: Palette },
  { id: "accessibility", label: "Accessibility", icon: Accessibility },
  { id: "audio", label: "Audio", icon: Volume2 },
  { id: "notifications", label: "Notifications", icon: Bell, auth: true },
  { id: "player", label: "Game player", icon: Gamepad2 },
  { id: "library", label: "Library", icon: Library },
  { id: "storage", label: "Storage", icon: HardDrive },
] as const;

function Section({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-[2px] bg-black/25 p-5">
      <h2 className="text-[17px] text-white">{title}</h2>
      {description && <p className="mt-0.5 text-[13px] text-gd-muted">{description}</p>}
      <div className="mt-4 space-y-4">{children}</div>
    </section>
  );
}

function Toggle({ label, description, checked, onChange }: { label: string; description?: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-start justify-between gap-4">
      <span>
        <span className="block text-[14px] text-[#dcdedf]">{label}</span>
        {description && <span className="block text-[12px] text-gd-dim">{description}</span>}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={() => onChange(!checked)}
        className={cn("relative mt-0.5 h-6 w-11 shrink-0 rounded-full transition-colors", checked ? "bg-[#1a9fff]" : "bg-[#3d4450]")}
      >
        <span className={cn("absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform", checked ? "translate-x-[22px]" : "translate-x-0.5")} />
      </button>
    </label>
  );
}

function Choice<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <fieldset>
      <legend className="mb-1.5 text-[14px] text-[#dcdedf]">{label}</legend>
      <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={label}>
        {options.map((o) => (
          <button key={o.value} type="button" role="radio" aria-checked={value === o.value} onClick={() => onChange(o.value)} className={cn("gd-btn min-h-[30px] text-[13px]", value === o.value ? "gd-btn-blue" : "gd-btn-dark")}>
            {o.label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

export function SettingsView({ profile }: { profile: Profile }) {
  const params = useSearchParams();
  const router = useRouter();
  const viewer = useViewer();
  const toast = useToast();
  const { settings, update } = useSettings();
  const tabs = TABS.filter((t) => !("auth" in t && t.auth) || viewer);
  const [tab, setTab] = useState<string>(params.get("tab") && tabs.some((t) => t.id === params.get("tab")) ? params.get("tab")! : tabs[0].id);
  useEffect(() => {
    const t = params.get("tab");
    if (t && tabs.some((x) => x.id === t)) setTab(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);

  const save = async (patch: Partial<ClientSettings>) => {
    try {
      await update(patch);
    } catch (e) {
      toast(`Couldn't save: ${(e as Error).message}`, "error");
    }
  };

  return (
    <div className="flex flex-col gap-5 md:flex-row">
      <nav aria-label="Settings sections" className="flex shrink-0 gap-1 overflow-x-auto md:w-[220px] md:flex-col">
        {tabs.map((t) => (
          <button
            key={t.id}
            onClick={() => {
              setTab(t.id);
              router.replace(`/settings?tab=${t.id}`, { scroll: false });
            }}
            aria-current={tab === t.id ? "page" : undefined}
            className={cn("flex shrink-0 items-center gap-2 rounded-[2px] px-3 py-2 text-left text-[14px]", tab === t.id ? "bg-[#3d4450] text-white" : "text-[#b8b6b4] hover:bg-white/5 hover:text-white")}
          >
            <t.icon className="h-4 w-4" /> {t.label}
          </button>
        ))}
        {!viewer && <p className="mt-2 hidden px-3 text-[12px] text-gd-dim md:block">Signed-out preferences are saved in this browser. <Link href="/login?next=/settings" className="gd-link">Sign in</Link> to keep them on every device.</p>}
      </nav>

      <div className="min-w-0 flex-1 space-y-4">
        {tab === "account" && profile && <AccountTab profile={profile} />}
        {tab === "profile" && profile && <ProfileTab profile={profile} />}
        {tab === "privacy" && profile && <PrivacyTab profile={profile} />}
        {tab === "appearance" && (
          <Section title="Appearance" description="Changes apply immediately.">
            <Choice label="Theme" value={settings.theme as "dark"} options={[{ value: "dark", label: "GameDeck Blue" }, { value: "midnight", label: "Midnight" }, { value: "high-contrast", label: "High contrast" }]} onChange={(v) => save({ theme: v })} />
            <Choice label="Display density" value={settings.density as "comfortable"} options={[{ value: "comfortable", label: "Comfortable" }, { value: "compact", label: "Compact" }]} onChange={(v) => save({ density: v })} />
            <label className="block">
              <span className="mb-1.5 block text-[14px] text-[#dcdedf]">Language</span>
              <select value={settings.language} onChange={(e) => save({ language: e.target.value })} className="gd-input max-w-xs">
                <option value="en">English</option>
                <option value="es">Español</option>
                <option value="fr">Français</option>
                <option value="de">Deutsch</option>
              </select>
              <span className="mt-1 block text-[12px] text-gd-dim">Translates GameDeck&apos;s navigation and menus. Game descriptions stay in the language their developers wrote them in.</span>
            </label>
            <Toggle label="Game hover previews" description="Show screenshots and details when hovering over game cards." checked={settings.hoverPreviews} onChange={(v) => save({ hoverPreviews: v })} />
          </Section>
        )}
        {tab === "accessibility" && (
          <Section title="Accessibility">
            <Choice label="Reduce motion" value={settings.reducedMotion as "system"} options={[{ value: "system", label: "Use system setting" }, { value: "on", label: "Reduce" }, { value: "off", label: "Allow animations" }]} onChange={(v) => save({ reducedMotion: v })} />
            <label className="block">
              <span className="mb-1.5 flex justify-between text-[14px] text-[#dcdedf]">Text size <span className="text-gd-muted">{settings.fontScale}%</span></span>
              <input type="range" min={90} max={130} step={5} value={settings.fontScale} onChange={(e) => save({ fontScale: Number(e.target.value) })} className="w-full max-w-sm accent-[#66c0f4]" aria-label="Text size" />
            </label>
            <Toggle label="Underline links" description="Makes links in page content easier to tell apart." checked={settings.underlineLinks} onChange={(v) => save({ underlineLinks: v })} />
            <p className="text-[12px] text-gd-dim">Tip: the High contrast theme (Appearance) uses a black background, white text and a yellow focus outline.</p>
          </Section>
        )}
        {tab === "audio" && (
          <Section title="Audio" description="Applies to games through GameDeck's player.">
            <label className="block">
              <span className="mb-1.5 flex justify-between text-[14px] text-[#dcdedf]">Default game volume <span className="text-gd-muted">{settings.masterVolume}%</span></span>
              <input type="range" min={0} max={100} value={settings.masterVolume} onChange={(e) => save({ masterVolume: Number(e.target.value) })} className="w-full max-w-sm accent-[#66c0f4]" aria-label="Default game volume" />
            </label>
            <Toggle label="Mute games in the background" description="Silence the game when you switch tabs or minimize the window." checked={settings.muteInBackground} onChange={(v) => save({ muteInBackground: v })} />
          </Section>
        )}
        {tab === "notifications" && (
          <Section title="Notifications" description="Choose what GameDeck notifies you about.">
            {(
              [
                ["friendRequests", "Friend requests", "When someone sends or accepts a friend request"],
                ["messages", "Direct messages", "When a friend messages you"],
                ["replies", "Discussion replies", "When someone replies to your discussions"],
                ["wishlist", "Wishlist", "When a wishlisted game becomes playable"],
                ["gameUpdates", "Game updates", "When a game in your library gets a new version"],
                ["reviewVotes", "Review votes", "When someone finds your review helpful"],
              ] as const
            ).map(([key, label, desc]) => (
              <Toggle key={key} label={label} description={desc} checked={!!settings.notificationPrefs[key]} onChange={(v) => save({ notificationPrefs: { ...settings.notificationPrefs, [key]: v } as ClientSettings["notificationPrefs"] })} />
            ))}
          </Section>
        )}
        {tab === "player" && (
          <Section title="Game player">
            <Toggle label="Start games in fullscreen" description="Your browser may require a click before entering fullscreen." checked={settings.playerPrefs.autoFullscreen} onChange={(v) => save({ playerPrefs: { ...settings.playerPrefs, autoFullscreen: v } })} />
            <Toggle label="Confirm before exiting a game" checked={settings.playerPrefs.confirmExit} onChange={(v) => save({ playerPrefs: { ...settings.playerPrefs, confirmExit: v } })} />
            <Choice label="On-screen controller for retro games" value={settings.playerPrefs.touchControls as "auto"} options={[{ value: "auto", label: "Touch screens only" }, { value: "always", label: "Always" }, { value: "never", label: "Never" }]} onChange={(v) => save({ playerPrefs: { ...settings.playerPrefs, touchControls: v } })} />
          </Section>
        )}
        {tab === "library" && (
          <Section title="Library">
            <Choice label="Default library view" value={settings.defaultLibraryView as "grid"} options={[{ value: "grid", label: "Grid" }, { value: "list", label: "List" }]} onChange={(v) => save({ defaultLibraryView: v })} />
          </Section>
        )}
        {tab === "storage" && <StorageTab />}
      </div>
    </div>
  );
}

function AccountTab({ profile }: { profile: NonNullable<Profile> }) {
  const toast = useToast();
  const router = useRouter();
  const [pw, setPw] = useState({ current: "", next: "", confirm: "" });
  const [del, setDel] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <>
      <Section title="Account details">
        <dl className="grid grid-cols-[140px_1fr] gap-y-2 text-[14px]">
          <dt className="text-gd-dim">Email</dt><dd className="text-[#dcdedf]">{profile.email}</dd>
          <dt className="text-gd-dim">Username</dt><dd className="text-[#dcdedf]">@{profile.username}</dd>
          <dt className="text-gd-dim">Member since</dt><dd className="text-[#dcdedf]"><DateText date={profile.createdAt} /></dd>
        </dl>
      </Section>
      <Section title="Change password">
        <form
          className="grid max-w-md gap-3"
          onSubmit={async (e) => {
            e.preventDefault();
            if (pw.next.length < 8) return toast("New password must be at least 8 characters.", "error");
            if (pw.next !== pw.confirm) return toast("New passwords don't match.", "error");
            setBusy(true);
            const { error } = await authClient.changePassword({ currentPassword: pw.current, newPassword: pw.next, revokeOtherSessions: true });
            setBusy(false);
            if (error) return toast(error.message ?? "Couldn't change password.", "error");
            setPw({ current: "", next: "", confirm: "" });
            toast("Password changed. Other devices were signed out.", "success");
          }}
        >
          <input type="password" autoComplete="current-password" placeholder="Current password" aria-label="Current password" required value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} className="gd-input" />
          <input type="password" autoComplete="new-password" placeholder="New password" aria-label="New password" required value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} className="gd-input" />
          <input type="password" autoComplete="new-password" placeholder="Confirm new password" aria-label="Confirm new password" required value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} className="gd-input" />
          <button disabled={busy} className="gd-btn gd-btn-blue w-fit">Update password</button>
        </form>
      </Section>
      <Section title="Delete account" description="Permanently deletes your account, library, wishlist, reviews, messages and play history. Discussion posts remain but show as from a deleted user. This can't be undone.">
        <form
          className="grid max-w-md gap-3"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!confirm("Delete your GameDeck account permanently?")) return;
            setBusy(true);
            const { error } = await authClient.deleteUser({ password: del });
            setBusy(false);
            if (error) return toast(error.message ?? "Couldn't delete your account.", "error");
            toast("Your account was deleted.", "success");
            router.push("/");
            router.refresh();
          }}
        >
          <input type="password" autoComplete="current-password" placeholder="Enter your password to confirm" aria-label="Password to confirm account deletion" required value={del} onChange={(e) => setDel(e.target.value)} className="gd-input" />
          <button disabled={busy || !del} className="gd-btn gd-btn-danger w-fit">Delete my account</button>
        </form>
      </Section>
    </>
  );
}

function ProfileTab({ profile }: { profile: NonNullable<Profile> }) {
  const toast = useToast();
  const router = useRouter();
  const [name, setName] = useState(profile.name);
  const [bio, setBio] = useState(profile.bio);
  const [image, setImage] = useState(profile.image);
  const [busy, setBusy] = useState(false);
  return (
    <Section title="Public profile" description={`Shown at /profile/${profile.username}`}>
      <div className="flex items-center gap-4">
        <Avatar user={{ username: profile.username, name, image }} size={84} />
        <div className="space-y-2">
          <label className="gd-btn gd-btn-soft cursor-pointer text-[13px]">
            Upload avatar
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="sr-only"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                if (file.size > 2 * 1024 * 1024) return toast("Avatar must be 2 MB or smaller.", "error");
                const form = new FormData();
                form.append("file", file);
                try {
                  const r = await api<{ image: string }>("/api/profile/avatar", { body: form });
                  setImage(r.image);
                  toast("Avatar updated", "success");
                  router.refresh();
                } catch (err) {
                  toast((err as Error).message, "error");
                }
              }}
            />
          </label>
          {image && (
            <button
              onClick={async () => {
                await api("/api/profile", { method: "PATCH", body: { image: null } });
                setImage(null);
                router.refresh();
              }}
              className="block text-[12px] text-gd-dim hover:text-white"
            >
              Remove avatar
            </button>
          )}
          <p className="text-[11px] text-gd-dim">PNG, JPEG or WebP, up to 2 MB.</p>
        </div>
      </div>
      <form
        className="grid max-w-xl gap-3"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          try {
            await api("/api/profile", { method: "PATCH", body: { name, bio } });
            toast("Profile saved", "success");
            router.refresh();
          } catch (err) {
            toast((err as Error).message, "error");
          } finally {
            setBusy(false);
          }
        }}
      >
        <label className="block"><span className="gd-label">Display name</span><input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} required className="gd-input" /></label>
        <label className="block"><span className="gd-label">Summary</span><textarea value={bio} onChange={(e) => setBio(e.target.value)} maxLength={600} rows={4} className="gd-input" placeholder="Tell other players about yourself" /><span className="mt-1 block text-right text-[11px] text-gd-dim">{bio.length}/600</span></label>
        <button disabled={busy} className="gd-btn gd-btn-green w-fit">Save profile</button>
      </form>
    </Section>
  );
}

function PrivacyTab({ profile }: { profile: NonNullable<Profile> }) {
  const toast = useToast();
  const router = useRouter();
  const [p, setP] = useState({ profileVisibility: profile.profileVisibility, libraryVisibility: profile.libraryVisibility, showCurrentlyPlaying: profile.showCurrentlyPlaying, allowMessagesFrom: profile.allowMessagesFrom });
  const save = async (patch: Partial<typeof p>) => {
    setP((x) => ({ ...x, ...patch }));
    try {
      await api("/api/profile", { method: "PATCH", body: patch });
      toast("Privacy settings saved", "success");
      router.refresh();
    } catch (e) {
      toast((e as Error).message, "error");
    }
  };
  const opts = [
    { value: "public", label: "Public" },
    { value: "friends", label: "Friends only" },
    { value: "private", label: "Private" },
  ];
  return (
    <Section title="Privacy" description="Control who can see your profile and activity.">
      <Choice label="Profile (summary, activity, screenshots)" value={p.profileVisibility} options={opts} onChange={(v) => save({ profileVisibility: v })} />
      <Choice label="Game library and playtime" value={p.libraryVisibility} options={opts} onChange={(v) => save({ libraryVisibility: v })} />
      <Choice label="Who can send you direct messages" value={p.allowMessagesFrom} options={[{ value: "public", label: "Anyone" }, { value: "friends", label: "Friends only" }, { value: "private", label: "Nobody" }]} onChange={(v) => save({ allowMessagesFrom: v })} />
      <Toggle label="Share what I'm playing" description="Friends see “Currently playing” while you're in a game." checked={p.showCurrentlyPlaying} onChange={(v) => save({ showCurrentlyPlaying: v })} />
    </Section>
  );
}

function StorageTab() {
  const toast = useToast();
  const [est, setEst] = useState<{ usage: number; quota: number } | null>(null);
  const [caches_, setCaches] = useState<{ name: string; count: number }[]>([]);
  const refresh = async () => {
    const e = await navigator.storage?.estimate?.().catch(() => null);
    if (e) setEst({ usage: e.usage ?? 0, quota: e.quota ?? 0 });
    if ("caches" in window) {
      const names = await caches.keys();
      setCaches(await Promise.all(names.map(async (n) => ({ name: n, count: (await (await caches.open(n)).keys()).length }))));
    }
  };
  useEffect(() => {
    void refresh();
  }, []);
  return (
    <Section title="Storage" description="Data GameDeck keeps in this browser.">
      <div className="text-[14px] text-[#dcdedf]">{est ? <>Using {formatBytes(est.usage)} of {formatBytes(est.quota)} available to GameDeck in this browser.</> : "Storage information isn't available in this browser."}</div>
      {caches_.length > 0 && (
        <ul className="space-y-1 text-[13px] text-gd-muted">
          {caches_.map((c) => <li key={c.name}>{c.name.replace("gamedeck-", "").replace(/-v\d+$/, "")} cache · {c.count} items</li>)}
        </ul>
      )}
      <div className="flex flex-wrap gap-2">
        <button
          onClick={async () => {
            for (const n of await caches.keys()) if (n !== "gamedeck-pages-v1") await caches.delete(n);
            toast("Cleared cached artwork and page assets", "success");
            void refresh();
          }}
          className="gd-btn gd-btn-dark text-[13px]"
        >
          Clear cached artwork
        </button>
        <button
          onClick={() => {
            try {
              ["gd_recent_searches", "gd_recently_viewed"].forEach((k) => localStorage.removeItem(k));
              toast("Cleared recent searches and recently viewed games", "success");
            } catch {}
          }}
          className="gd-btn gd-btn-dark text-[13px]"
        >
          Clear search &amp; viewing history
        </button>
        <Link href="/downloads" className="gd-btn gd-btn-soft text-[13px]">Manage offline games</Link>
      </div>
    </Section>
  );
}
