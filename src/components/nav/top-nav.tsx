"use client";
import * as DM from "@radix-ui/react-dropdown-menu";
import { Bell, ChevronDown, Download, LogOut, Menu, Settings, Shield, User, Users, X } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import useSWR from "swr";
import { Avatar } from "@/components/ui/avatar";
import { useT, useViewer } from "@/components/providers";
import { signOut } from "@/lib/auth-client";
import { cn } from "@/lib/format";
import type { TKey } from "@/lib/i18n";
import { Logo } from "./logo";
import { SearchBox } from "./search-box";

type Counts = { notifications: number; messages: number; friendRequests: number; wishlist: number; updates: number };

type NavItem = { key: string; label: TKey | string; href: string; match: RegExp; items: { label: TKey | string; href: string }[] };

function useNavItems(username: string | null): NavItem[] {
  return [
    {
      key: "store",
      label: "store",
      href: "/",
      match: /^\/($|store|game|search|submit)/,
      items: [
        { label: "home", href: "/" },
        { label: "browse", href: "/store/browse" },
        { label: "retro", href: "/store/retro" },
        { label: "html5", href: "/store/browse?platform=html5" },
        { label: "discoveryQueue", href: "/store/queue" },
        { label: "wishlist", href: "/wishlist" },
        { label: "submitGame", href: "/submit" },
      ],
    },
    {
      key: "library",
      label: "library",
      href: "/library",
      match: /^\/(library|play|downloads)/,
      items: [
        { label: "home", href: "/library" },
        { label: "collections", href: "/library?view=collections" },
        { label: "downloads", href: "/downloads" },
      ],
    },
    {
      key: "community",
      label: "community",
      href: "/community",
      match: /^\/community/,
      items: [
        { label: "home", href: "/community" },
        { label: "discussions", href: "/community/discussions" },
        { label: "reviews", href: "/community/reviews" },
        { label: "screenshots", href: "/community/screenshots" },
      ],
    },
    {
      key: "profile",
      label: username ?? "profile",
      href: username ? `/profile/${username}` : "/login?next=/profile",
      match: /^\/(profile|friends|messages|notifications|wishlist)/,
      items: username
        ? [
            { label: "activity", href: `/profile/${username}` },
            { label: "friends", href: "/friends" },
            { label: "messages", href: "/messages" },
            { label: "wishlist", href: "/wishlist" },
            { label: "editProfile", href: "/settings?tab=profile" },
          ]
        : [
            { label: "signIn", href: "/login" },
            { label: "signUp", href: "/register" },
          ],
    },
  ];
}

function Badge({ n }: { n: number }) {
  if (!n) return null;
  return (
    <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#5c7e10] px-1 text-[10px] font-bold text-white" aria-hidden>
      {n > 99 ? "99+" : n}
    </span>
  );
}

function HoverMenu({ item, active, t }: { item: NavItem; active: boolean; t: (k: TKey) => string }) {
  const [open, setOpen] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const label = (l: string) => t(l as TKey) ?? l;
  const show = () => {
    if (timer.current) clearTimeout(timer.current);
    setOpen(true);
  };
  const hide = () => {
    timer.current = setTimeout(() => setOpen(false), 120);
  };
  return (
    <DM.Root open={open} onOpenChange={setOpen} modal={false}>
      <div onPointerEnter={(e) => e.pointerType === "mouse" && show()} onPointerLeave={(e) => e.pointerType === "mouse" && hide()} className="relative flex h-full items-center">
        <Link
          href={item.href}
          aria-current={active ? "page" : undefined}
          className={cn(
            "flex h-full items-center border-b-[3px] px-3 pt-[3px] font-[family-name:var(--font-display)] text-[14px] font-bold uppercase tracking-[0.06em] transition-colors",
            active ? "border-gd-accent text-gd-accent" : "border-transparent text-[#dcdedf] hover:text-white",
          )}
        >
          <span className="max-w-[140px] truncate">{label(item.label)}</span>
        </Link>
        <DM.Trigger className="flex h-full items-center px-0.5 text-gd-dim hover:text-white data-[state=open]:text-white" aria-label={`${label(item.label)} menu`}>
          <ChevronDown className="h-3.5 w-3.5" />
        </DM.Trigger>
        <DM.Portal>
          <DM.Content
            align="start"
            sideOffset={0}
            onPointerEnter={show}
            onPointerLeave={hide}
            className="z-[90] min-w-[200px] rounded-b-sm bg-[#3d4450] py-1.5 shadow-xl shadow-black/60"
          >
            {item.items.map((sub) => (
              <DM.Item key={sub.href} asChild>
                <Link href={sub.href} className="block px-4 py-1.5 text-[13px] text-[#dcdedf] outline-none data-[highlighted]:bg-[#dcdedf] data-[highlighted]:text-[#171a21]">
                  {label(sub.label)}
                </Link>
              </DM.Item>
            ))}
          </DM.Content>
        </DM.Portal>
      </div>
    </DM.Root>
  );
}

export function TopNav() {
  const viewer = useViewer();
  const t = useT();
  const pathname = usePathname();
  const router = useRouter();
  const [drawer, setDrawer] = useState(false);
  const { data: counts } = useSWR<Counts>(viewer ? "/api/me/counts" : null, { refreshInterval: 20_000 });
  const items = useNavItems(viewer?.username ?? null);

  useEffect(() => {
    setDrawer(false);
  }, [pathname]);
  if (pathname?.startsWith("/play/")) return null; // player is full-screen

  const iconBtn = "relative flex h-9 w-9 items-center justify-center rounded-sm text-[#b8b6b4] hover:bg-white/10 hover:text-white";
  const friendBadge = (counts?.friendRequests ?? 0) + (counts?.messages ?? 0);

  return (
    <header className="sticky top-0 z-[70] bg-gd-header shadow-[0_1px_0_rgba(0,0,0,.6)]">
      <div className="mx-auto flex h-[58px] max-w-[1240px] items-center gap-2 px-3 sm:px-5">
        <button className={cn(iconBtn, "md:hidden")} onClick={() => setDrawer(true)} aria-label="Open menu" aria-expanded={drawer}>
          <Menu className="h-5 w-5" />
        </button>
        <Link href="/" className="mr-3 shrink-0" aria-label="GameDeck home">
          <Logo />
        </Link>
        <nav aria-label="Main" className="hidden h-full items-stretch md:flex">
          {items.map((item) => (
            <HoverMenu key={item.key} item={item} active={item.match.test(pathname ?? "/")} t={t} />
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-1">
          <div className="hidden w-[260px] lg:block">
            <SearchBox />
          </div>
          <Link href="/search" className={cn(iconBtn, "lg:hidden")} aria-label={t("search")}>
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" />
            </svg>
          </Link>
          <Link href="/downloads" className={cn(iconBtn, "hidden sm:flex", pathname?.startsWith("/downloads") && "text-gd-accent")} aria-label={`${t("downloads")}${counts?.updates ? ` (${counts.updates} updates)` : ""}`} title={t("downloads")}>
            <Download className="h-5 w-5" />
            <Badge n={counts?.updates ?? 0} />
          </Link>
          {viewer && (
            <Link href="/friends" className={cn(iconBtn, pathname?.startsWith("/friends") && "text-gd-accent")} aria-label={`${t("friends")}${friendBadge ? ` (${friendBadge} new)` : ""}`} title={t("friends")}>
              <Users className="h-5 w-5" />
              <Badge n={friendBadge} />
            </Link>
          )}
          {viewer && (
            <Link href="/notifications" className={cn(iconBtn, pathname?.startsWith("/notifications") && "text-gd-accent")} aria-label={`${t("notifications")}${counts?.notifications ? ` (${counts.notifications} unread)` : ""}`} title={t("notifications")}>
              <Bell className="h-5 w-5" />
              <Badge n={counts?.notifications ?? 0} />
            </Link>
          )}
          <Link href="/settings" className={cn(iconBtn, "hidden sm:flex", pathname?.startsWith("/settings") && "text-gd-accent")} aria-label={t("settings")} title={t("settings")}>
            <Settings className="h-5 w-5" />
          </Link>
          {viewer ? (
            <DM.Root modal={false}>
              <DM.Trigger className="ml-1 flex items-center gap-2 rounded-sm px-1.5 py-1 hover:bg-white/10" aria-label="Account menu">
                <Avatar user={viewer} size={30} online />
                <span className="hidden max-w-[110px] truncate text-[13px] text-[#b8b6b4] xl:inline">{viewer.name}</span>
                <ChevronDown className="hidden h-3.5 w-3.5 text-gd-dim xl:inline" />
              </DM.Trigger>
              <DM.Portal>
                <DM.Content align="end" sideOffset={6} className="z-[90] min-w-[210px] rounded-sm bg-[#3d4450] py-1.5 text-[13px] shadow-xl shadow-black/60">
                  {[
                    { href: `/profile/${viewer.username}`, label: t("viewProfile"), icon: User },
                    { href: "/settings?tab=account", label: t("account"), icon: Settings },
                    ...(viewer.role === "admin" ? [{ href: "/admin", label: t("admin"), icon: Shield }] : []),
                  ].map((i) => (
                    <DM.Item key={i.href} asChild>
                      <Link href={i.href} className="flex items-center gap-2 px-4 py-1.5 text-[#dcdedf] outline-none data-[highlighted]:bg-[#dcdedf] data-[highlighted]:text-[#171a21]">
                        <i.icon className="h-4 w-4" /> {i.label}
                      </Link>
                    </DM.Item>
                  ))}
                  <DM.Separator className="my-1 h-px bg-white/10" />
                  <DM.Item
                    onSelect={async () => {
                      await signOut();
                      router.push("/");
                      router.refresh();
                    }}
                    className="flex cursor-pointer items-center gap-2 px-4 py-1.5 text-[#dcdedf] outline-none data-[highlighted]:bg-[#dcdedf] data-[highlighted]:text-[#171a21]"
                  >
                    <LogOut className="h-4 w-4" /> {t("signOut")}
                  </DM.Item>
                </DM.Content>
              </DM.Portal>
            </DM.Root>
          ) : (
            <div className="ml-1 flex items-center gap-1">
              <Link href={`/login?next=${encodeURIComponent(pathname ?? "/")}`} className="gd-btn gd-btn-green min-h-8 px-3 text-[13px]">
                {t("signIn")}
              </Link>
              <Link href="/register" className="hidden px-2 text-[13px] text-[#b8b6b4] hover:text-white sm:inline">
                {t("signUp")}
              </Link>
            </div>
          )}
        </div>
      </div>

      {drawer && (
        <div className="fixed inset-0 z-[95] md:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <button className="absolute inset-0 bg-black/70" aria-label="Close menu" onClick={() => setDrawer(false)} />
          <div className="absolute inset-y-0 left-0 flex w-[84%] max-w-[330px] flex-col overflow-y-auto bg-gd-header shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/10 p-4">
              <Logo />
              <button className={iconBtn} onClick={() => setDrawer(false)} aria-label="Close menu">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="p-3">
              <SearchBox onNavigate={() => setDrawer(false)} />
            </div>
            <nav aria-label="Mobile" className="flex flex-col pb-6">
              {items.map((item) => (
                <div key={item.key} className="border-b border-white/5 py-2">
                  <Link href={item.href} className={cn("block px-4 py-2 font-bold uppercase tracking-wide", item.match.test(pathname ?? "/") ? "text-gd-accent" : "text-white")}>
                    {t(item.label as TKey) ?? item.label}
                  </Link>
                  {item.items.map((s) => (
                    <Link key={s.href} href={s.href} className="block px-7 py-1.5 text-sm text-gd-muted hover:text-white">
                      {t(s.label as TKey) ?? s.label}
                    </Link>
                  ))}
                </div>
              ))}
              {[
                { href: "/downloads", label: t("downloads") },
                { href: "/notifications", label: t("notifications") },
                { href: "/settings", label: t("settings") },
                ...(viewer?.role === "admin" ? [{ href: "/admin", label: t("admin") }] : []),
              ].map((l) => (
                <Link key={l.href} href={l.href} className="px-4 py-2.5 text-sm text-[#dcdedf] hover:bg-white/5">
                  {l.label}
                </Link>
              ))}
            </nav>
          </div>
        </div>
      )}
    </header>
  );
}
