"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { signOut, useSession } from "next-auth/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Bell,
  CalendarClock,
  Check,
  CheckCheck,
  ChevronDown,
  FileCheck2,
  LayoutGrid,
  LogOut,
  MapPin,
  Plus,
  Search,
  Settings,
  UserCircle2,
  Volume2,
  VolumeX,
} from "lucide-react";
import { toast } from "sonner";
import {
  attachAudioUnlock,
  playNotificationChime,
  readNotificationMuted,
  writeNotificationMuted,
} from "@/lib/sound";
import { notifyCrmMutation } from "@/lib/crm-sync";
import { AppLauncher } from "./app-launcher";
import { CapabilitiesProvider } from "./capabilities-context";
import { CommandPalette } from "./command-palette";
import { ProfileModal } from "./profile-modal";
import { WorkspaceTabs } from "./workspace-tabs";
import type { Capability } from "@/lib/access";
import {
  appsForCapabilities,
  findApp,
  isTabActive,
  quickCreateForCapabilities,
} from "@/lib/apps";

type MenuId = "create" | "notifications" | "branch" | "user" | "tabs" | null;

interface NotificationItem {
  id: string;
  type: string;
  severity: string;
  title: string;
  body: string;
  recordUrl: string | null;
  dueAt: string | null;
  readAt: string | null;
  createdAt: string;
}

export function AppShell({
  children,
  capabilities,
  permissionSets = [],
}: {
  children: React.ReactNode;
  capabilities: Capability[];
  permissionSets?: { id: string; name: string }[];
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { data: session, status } = useSession();
  const user = session?.user;

  const [menu, setMenu] = useState<MenuId>(null);
  const [launcherOpen, setLauncherOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [branches, setBranches] = useState<{ id: string; name: string }[]>([]);
  const [switching, setSwitching] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [muted, setMuted] = useState(false);
  const seenNotifIdsRef = useRef<Set<string> | null>(null);
  const lastSyncAtRef = useRef<number>(0);

  const role = user?.role ?? null;
  const caps = useMemo(() => new Set<Capability>(capabilities), [capabilities]);
  const apps = useMemo(() => appsForCapabilities(caps), [caps]);
  const quickCreate = useMemo(() => quickCreateForCapabilities(caps), [caps]);
  const activeApp = useMemo(() => {
    const matched = findApp(pathname);
    return apps.find((app) => app.id === matched.id) ?? apps[0] ?? matched;
  }, [apps, pathname]);
  const ActiveIcon = activeApp.icon;
  const canSetup = apps.some((app) => app.id === "admin");
  const canSwitchBranch = caps.has("branch.switch");
  const isHeadAdmin = role === "HEAD_ADMIN";

  const roleLabel = (role ?? "STAFF").replace(/_/g, " ");
  const initials = (user?.name || user?.email || "?")
    .split(/[\s@.]+/)
    .filter(Boolean)
    .map((part) => part[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

  const activeBranchName = user?.activeBranchId
    ? branches.find((b) => b.id === user.activeBranchId)?.name ?? user?.branchName ?? "Branch"
    : isHeadAdmin
      ? "All Branches"
      : user?.branchName ?? "Branch";

  const loadNotifications = useCallback(async (opts: { syncDeadlines?: boolean } = {}) => {
    if (status !== "authenticated") return;
    const nowMs = Date.now();
    const shouldSync = opts.syncDeadlines && nowMs - lastSyncAtRef.current > 60_000;
    if (shouldSync) lastSyncAtRef.current = nowMs;

    try {
      const res = await fetch(`/api/notifications${shouldSync ? "?sync=1" : ""}`);
      if (!res.ok) return;
      const data = (await res.json()) as {
        notifications?: NotificationItem[];
        unreadCount?: number;
      };
      const items = Array.isArray(data.notifications) ? data.notifications : [];
      setNotifications(items);
      setUnreadCount(Number(data.unreadCount || 0));

      const seen = seenNotifIdsRef.current;
      if (seen === null) {
        seenNotifIdsRef.current = new Set(items.map((item) => item.id));
        return;
      }

      const freshUnread = items.filter((item) => !item.readAt && !seen.has(item.id));
      for (const item of items) seen.add(item.id);

      if (freshUnread.length > 0) {
        playNotificationChime();
        notifyCrmMutation([
          "notification",
          "opportunity",
          "quotation",
          "accreditation",
          "lead",
          "company",
          "activity",
          "dashboard",
        ]);
        const top = freshUnread[0];
        toast.info(top.title, {
          description: top.body,
          ...(top.recordUrl
            ? {
                action: {
                  label: "Open",
                  onClick: () => router.push(top.recordUrl!),
                },
              }
            : {}),
        });
      }
    } catch {
      // Ignore transient poll failures.
    }
  }, [status, router]);

  useEffect(() => {
    setMenu(null);
    setLauncherOpen(false);
    setPaletteOpen(false);
  }, [pathname]);

  useEffect(() => {
    setMuted(readNotificationMuted());
    return attachAudioUnlock();
  }, []);

  useEffect(() => {
    loadNotifications({ syncDeadlines: true });
  }, [loadNotifications, pathname]);

  useEffect(() => {
    if (status !== "authenticated") return;
    const interval = window.setInterval(() => {
      loadNotifications();
    }, 30_000);
    return () => window.clearInterval(interval);
  }, [status, loadNotifications]);

  const toggleMute = () => {
    setMuted((prev) => {
      const next = !prev;
      writeNotificationMuted(next);
      return next;
    });
  };

  const handleNotificationClick = async (item: NotificationItem) => {
    if (!item.readAt) {
      const nowIso = new Date().toISOString();
      setNotifications((prev) =>
        prev.map((n) => (n.id === item.id ? { ...n, readAt: nowIso } : n))
      );
      setUnreadCount((prev) => Math.max(0, prev - 1));
      fetch(`/api/notifications/${item.id}/read`, { method: "POST" }).catch(() => {});
    }
    setMenu(null);
    if (item.recordUrl) {
      router.push(item.recordUrl);
    }
  };

  const handleMarkAllRead = async () => {
    const nowIso = new Date().toISOString();
    setNotifications((prev) => prev.map((n) => (n.readAt ? n : { ...n, readAt: nowIso })));
    setUnreadCount(0);
    try {
      await fetch("/api/notifications/read-all", { method: "POST" });
    } catch {
      loadNotifications();
    }
  };

  useEffect(() => {
    if (!canSwitchBranch) return;
    fetch("/api/branches")
      .then((r) => (r.ok ? r.json() : null))
      .then((res) => setBranches(res?.data || []))
      .catch(() => setBranches([]));
  }, [canSwitchBranch]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && menu) {
        setMenu(null);
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setMenu(null);
        setPaletteOpen(true);
        return;
      }
      if (e.key === "/" && !e.metaKey && !e.ctrlKey && !e.altKey) {
        const target = e.target as HTMLElement | null;
        if (
          target &&
          (["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName) || target.isContentEditable)
        ) {
          return;
        }
        e.preventDefault();
        setMenu(null);
        setPaletteOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [menu]);

  const toggleMenu = (id: Exclude<MenuId, null>) => {
    setMenu((current) => {
      const next = current === id ? null : id;
      if (next === "notifications") loadNotifications();
      return next;
    });
  };

  const switchBranch = async (branchId: string) => {
    setSwitching(true);
    try {
      const res = await fetch("/api/auth/switch-branch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ branchId: branchId || null }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        toast.error(data.error || "Failed to switch branch");
        return;
      }
      setMenu(null);
      router.refresh();
      window.location.reload();
    } catch {
      toast.error("Failed to switch branch");
    } finally {
      setSwitching(false);
    }
  };

  const hasCriticalUnread = notifications.some((n) => !n.readAt && n.severity === "critical");

  return (
    <CapabilitiesProvider capabilities={capabilities}>
      <div className="flex h-screen flex-col overflow-hidden bg-shell">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-[90] focus:rounded focus:bg-white focus:px-3 focus:py-1.5 focus:text-sm focus:text-brand focus:shadow"
      >
        Skip to content
      </a>

      <header className="relative z-40 flex h-12 shrink-0 items-center gap-1 border-b border-line bg-white px-2">
        <button
          type="button"
          className="shell-icon-btn"
          aria-label="Open App Launcher"
          aria-haspopup="dialog"
          onClick={() => {
            setMenu(null);
            setLauncherOpen(true);
          }}
        >
          <LayoutGrid size={18} />
        </button>

        <Link
          href="/dashboard"
          title="Coldprime CRM home"
          className="flex items-center gap-1.5 rounded px-1.5 py-1 no-underline hover:bg-shell"
        >
          <Image
            src="/brand/coldprime-logo.png"
            alt=""
            width={512}
            height={512}
            unoptimized
            className="h-8 w-8 shrink-0 object-contain"
          />
          <span className="text-[15px] font-bold tracking-tight text-ink">COLDPRIME</span>
          <span className="hidden rounded bg-brand-light px-1 py-0.5 text-[9px] font-bold uppercase tracking-wider text-brand-dark sm:inline">
            CRM
          </span>
        </Link>

        <span className="mx-2 hidden h-5 w-px bg-line sm:block" />

        <div className="hidden min-w-0 items-center gap-1.5 text-[13px] md:flex">
          <ActiveIcon size={15} className="shrink-0 text-brand" />
          <span className="truncate font-medium text-ink">{activeApp.label}</span>
        </div>

        <div className="flex-1" />

        <button
          type="button"
          onClick={() => setPaletteOpen(true)}
          className="hidden h-8 w-[300px] items-center gap-2 rounded border border-line bg-shell px-2.5 text-[13px] text-ink-muted hover:bg-[#ecebea] lg:flex xl:w-[360px]"
        >
          <Search size={15} />
          <span className="truncate">Search records &amp; pages...</span>
          <kbd className="ml-auto rounded border border-line bg-white px-1.5 py-0.5 text-[10px] font-medium xl:inline">
            Ctrl K
          </kbd>
        </button>

        <button
          type="button"
          className="shell-icon-btn lg:hidden"
          aria-label="Search"
          onClick={() => setPaletteOpen(true)}
        >
          <Search size={18} />
        </button>

        <div className="relative">
          <button
            type="button"
            className="shell-icon-btn"
            aria-label="Quick create"
            title="Quick create"
            aria-haspopup="menu"
            aria-expanded={menu === "create"}
            onClick={() => toggleMenu("create")}
          >
            <Plus size={19} />
          </button>
          {menu === "create" && (
            <MenuPanel width="w-56">
              <p className="shell-menu-label">Quick Create</p>
              {quickCreate.map((action) => {
                const Icon = action.icon;
                return (
                  <Link
                    key={action.id}
                    href={action.href}
                    onClick={() => setMenu(null)}
                    className="shell-menu-item"
                  >
                    <Icon size={16} className="text-brand" />
                    {action.label}
                  </Link>
                );
              })}
            </MenuPanel>
          )}
        </div>

        <div className="relative">
          <button
            type="button"
            className="shell-icon-btn"
            aria-label={unreadCount > 0 ? `Notifications (${unreadCount} unread)` : "Notifications"}
            title="Notifications"
            aria-haspopup="menu"
            aria-expanded={menu === "notifications"}
            onClick={() => toggleMenu("notifications")}
          >
            <Bell size={18} />
            {unreadCount > 0 && (
              <span
                className={`absolute -right-0.5 -top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full px-1 text-[10px] font-bold text-white ring-2 ring-white ${
                  hasCriticalUnread ? "bg-danger" : "bg-brand"
                }`}
              >
                {unreadCount > 99 ? "99+" : unreadCount}
              </span>
            )}
          </button>
          {menu === "notifications" && (
            <MenuPanel width="w-96" maxHeight>
              <div className="flex items-center justify-between gap-2 border-b border-line px-3 py-2">
                <div className="flex items-center gap-2">
                  <p className="text-[13px] font-semibold text-ink">Notifications</p>
                  {unreadCount > 0 && (
                    <span className="badge badge-blue">{unreadCount} unread</span>
                  )}
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={toggleMute}
                    aria-label={muted ? "Unmute notification chime" : "Mute notification chime"}
                    title={muted ? "Sound muted — click to unmute" : "Sound on — click to mute"}
                    className="rounded p-1 text-ink-muted hover:bg-shell hover:text-ink"
                  >
                    {muted ? <VolumeX size={14} /> : <Volume2 size={14} />}
                  </button>
                  {unreadCount > 0 && (
                    <button
                      type="button"
                      onClick={handleMarkAllRead}
                      className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-semibold text-brand hover:bg-brand-light"
                    >
                      <CheckCheck size={13} /> Mark all as read
                    </button>
                  )}
                </div>
              </div>

              {notifications.length === 0 ? (
                <div className="px-3 py-6 text-center">
                  <Bell size={22} className="mx-auto mb-2 text-[#c9c7c5]" />
                  <p className="text-[13px] font-medium text-ink">You&rsquo;re all caught up</p>
                  <p className="mt-0.5 text-[11px] text-ink-muted">
                    Record updates, assignments, and deadlines appear here.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-[#ecebea]">
                  {notifications.map((item) => {
                    const unread = !item.readAt;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleNotificationClick(item)}
                        className={`flex w-full items-start gap-2.5 px-3 py-2.5 text-left transition-colors hover:bg-shell ${
                          unread ? "bg-brand-light/40" : "bg-white"
                        }`}
                      >
                        <span className="mt-0.5 shrink-0">
                          {item.severity === "critical" ? (
                            <AlertTriangle size={15} className="text-danger" />
                          ) : item.severity === "warning" ? (
                            <CalendarClock size={15} className="text-warning" />
                          ) : (
                            <FileCheck2 size={15} className="text-brand" />
                          )}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center justify-between gap-2">
                            <span className={`truncate text-[12px] ${unread ? "font-semibold text-ink" : "font-medium text-ink-muted"}`}>
                              {item.title}
                            </span>
                            {unread && (
                              <span className="h-2 w-2 shrink-0 rounded-full bg-brand" aria-label="Unread" />
                            )}
                          </span>
                          <span className="mt-0.5 block text-[11px] leading-snug text-ink-muted">
                            {item.body}
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              <Link
                href="/activities"
                onClick={() => setMenu(null)}
                className="shell-menu-item border-t border-line text-brand"
              >
                Open activities →
              </Link>
            </MenuPanel>
          )}
        </div>

        {canSwitchBranch && (
          <div className="relative">
            <button
              type="button"
              className="shell-icon-btn flex max-w-[140px] gap-1 sm:max-w-[190px] sm:gap-1.5"
              aria-label={`Switch branch - ${activeBranchName}`}
              title={`Active branch: ${activeBranchName}`}
              aria-haspopup="menu"
              aria-expanded={menu === "branch"}
              onClick={() => toggleMenu("branch")}
              disabled={switching}
            >
              <MapPin size={15} className="shrink-0 text-brand" />
              <span className="hidden truncate text-[12px] font-medium sm:inline">
                {activeBranchName}
              </span>
              <ChevronDown size={13} className="shrink-0" />
            </button>
            {menu === "branch" && (
              <MenuPanel width="w-60">
                <p className="shell-menu-label">Active branch</p>
                {isHeadAdmin && (
                  <button
                    type="button"
                    className="shell-menu-item"
                    onClick={() => switchBranch("")}
                  >
                    <span className="flex w-4 justify-center">
                      {!user?.activeBranchId && <Check size={14} className="text-brand" />}
                    </span>
                    All Branches
                  </button>
                )}
                {branches.map((branch) => (
                  <button
                    key={branch.id}
                    type="button"
                    className="shell-menu-item"
                    onClick={() => switchBranch(branch.id)}
                  >
                    <span className="flex w-4 justify-center">
                      {user?.activeBranchId === branch.id && (
                        <Check size={14} className="text-brand" />
                      )}
                    </span>
                    <span className="truncate">{branch.name}</span>
                  </button>
                ))}
              </MenuPanel>
            )}
          </div>
        )}

        {canSetup && (
          <Link href="/users" className="shell-icon-btn" aria-label="Setup" title="Setup">
            <Settings size={18} />
          </Link>
        )}

        <div className="relative ml-0.5">
          <button
            type="button"
            className="flex h-8 items-center gap-1 rounded px-1 hover:bg-shell"
            aria-label={`User menu - ${initials || "Account"}`}
            aria-haspopup="menu"
            aria-expanded={menu === "user"}
            onClick={() => toggleMenu("user")}
          >
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-brand text-[11px] font-bold text-white">
              {initials || "?"}
            </span>
            <ChevronDown size={13} className="text-ink-muted" />
          </button>
          {menu === "user" && (
            <MenuPanel width="w-64">
              <div className="border-b border-line px-3 py-2.5">
                <p className="truncate text-[13px] font-semibold text-ink">
                  {user?.name ?? "Signed in"}
                </p>
                <p className="truncate text-[11px] text-ink-muted">{user?.email}</p>
                <p className="mt-1 text-[11px] uppercase tracking-wide text-ink-muted">
                  {roleLabel} · {activeBranchName}
                </p>
                {permissionSets.length > 0 && (
                  <p className="mt-1 text-[10px] text-ink-muted">
                    Permission sets: {permissionSets.map((set) => set.name).join(", ")}
                  </p>
                )}
              </div>
              <button
                type="button"
                className="shell-menu-item"
                onClick={() => {
                  setMenu(null);
                  setProfileOpen(true);
                }}
              >
                <UserCircle2 size={15} className="text-ink-muted" />
                My Profile
              </button>
              {canSetup && (
                <Link href="/users" onClick={() => setMenu(null)} className="shell-menu-item">
                  <Settings size={15} className="text-ink-muted" />
                  Setup
                </Link>
              )}
              <Link href="/activities" onClick={() => setMenu(null)} className="shell-menu-item">
                <Bell size={15} className="text-ink-muted" />
                My activities
              </Link>
              <button
                type="button"
                className="shell-menu-item border-t border-line text-danger"
                onClick={() => signOut({ callbackUrl: "/login" })}
                disabled={status === "loading"}
              >
                <LogOut size={15} />
                Sign out
              </button>
            </MenuPanel>
          )}
        </div>
      </header>

      {menu && (
        <div className="fixed inset-0 z-30" onMouseDown={() => setMenu(null)} aria-hidden="true" />
      )}

      <nav
        aria-label="App navigation"
        className="no-scrollbar flex h-10 shrink-0 items-stretch overflow-x-auto border-b border-line bg-white px-1"
      >
        {activeApp.tabs.map((tab) => {
          const active = isTabActive(tab.href, pathname);
          return (
            <Link
              key={`${activeApp.id}-${tab.id}`}
              href={tab.href}
              aria-current={active ? "page" : undefined}
              className={`shell-tab ${active ? "shell-tab-active" : ""}`}
            >
              {tab.label}
              {tab.planned && (
                <span className="rounded bg-shell px-1 py-0.5 text-[9px] font-bold uppercase tracking-wide text-ink-muted">
                  Soon
                </span>
              )}
            </Link>
          );
        })}
        <div className="flex-1" />
        <div className="relative flex items-center">
          <button
            type="button"
            className="shell-icon-btn"
            aria-label="All tabs"
            title="All sections & tabs"
            aria-haspopup="menu"
            aria-expanded={menu === "tabs"}
            onClick={() => toggleMenu("tabs")}
          >
            <ChevronDown size={16} />
          </button>
          {menu === "tabs" && (
            <MenuPanel width="w-72" maxHeight>
              {apps.map((app) => (
                <div key={app.id} className="border-b border-line py-1 last:border-b-0">
                  <p className="shell-menu-label flex items-center gap-1.5">
                    <app.icon size={12} className="text-ink-muted" />
                    {app.label}
                  </p>
                  {app.tabs.map((tab) => {
                    const active = isTabActive(tab.href, pathname);
                    return (
                      <Link
                        key={`${app.id}-${tab.id}`}
                        href={tab.href}
                        onClick={() => setMenu(null)}
                        className={`shell-menu-item pl-7 ${active ? "bg-brand-light font-semibold text-brand-dark" : ""}`}
                      >
                        {tab.label}
                        {tab.planned && (
                          <span className="ml-auto text-[9px] font-bold uppercase tracking-wide text-ink-muted">
                            Soon
                          </span>
                        )}
                      </Link>
                    );
                  })}
                </div>
              ))}
            </MenuPanel>
          )}
        </div>
      </nav>

      <WorkspaceTabs />

      <main id="main-content" tabIndex={-1} className="min-h-0 flex-1 overflow-hidden focus:outline-none">
        <div key={pathname} className="page-fade-in h-full overflow-y-auto">
          {children}
        </div>
      </main>

      <AppLauncher
        open={launcherOpen}
        onClose={() => setLauncherOpen(false)}
        apps={apps}
        onSearch={() => setPaletteOpen(true)}
      />

      <CommandPalette
        open={paletteOpen}
        onOpenChange={setPaletteOpen}
        apps={apps}
        quickCreate={quickCreate}
      />

      <ProfileModal open={profileOpen} onClose={() => setProfileOpen(false)} />
      </div>
    </CapabilitiesProvider>
  );
}

function MenuPanel({
  children,
  width = "w-56",
  maxHeight = false,
}: {
  children: React.ReactNode;
  width?: string;
  maxHeight?: boolean;
}) {
  return (
    <div
      role="menu"
      className={`absolute right-0 top-[calc(100%+6px)] z-50 overflow-y-auto rounded-md border border-line bg-white py-1 shadow-[0_4px_16px_rgba(0,0,0,0.16)] ${width} ${
        maxHeight ? "max-h-[70vh]" : ""
      }`}
    >
      {children}
    </div>
  );
}
