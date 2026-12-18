"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { signOut, useSession } from "next-auth/react";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Bell,
  CalendarClock,
  Check,
  ChevronDown,
  FileCheck2,
  LayoutGrid,
  LogOut,
  MapPin,
  Plus,
  Search,
  Settings,
  UserCircle2,
} from "lucide-react";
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

interface AlertSummary {
  overdueFollowUps: number;
  followUpsDueToday: number;
  accreditationsPending: number;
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
  const [alerts, setAlerts] = useState<AlertSummary>({
    overdueFollowUps: 0,
    followUpsDueToday: 0,
    accreditationsPending: 0,
  });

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

  const loadAlerts = useCallback(() => {
    if (status !== "authenticated") return;
    fetch("/api/dashboard")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!d) return;
        setAlerts({
          overdueFollowUps: Number(d.overdueFollowUps || 0),
          followUpsDueToday: Number(d.followUpsDueToday || 0),
          accreditationsPending: Number(d.accreditationsPending || 0),
        });
      })
      .catch(() => {});
  }, [status]);

  useEffect(() => {
    setMenu(null);
    setLauncherOpen(false);
    setPaletteOpen(false);
  }, [pathname]);

  useEffect(() => {
    loadAlerts();
  }, [loadAlerts, pathname]);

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
      if (next === "notifications") loadAlerts();
      return next;
    });
  };

  const switchBranch = async (branchId: string) => {
    setSwitching(true);
    try {
      await fetch("/api/auth/switch-branch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ branchId: branchId || null }),
      });
      setMenu(null);
      router.refresh();
      window.location.reload();
    } finally {
      setSwitching(false);
    }
  };

  const alertCount =
    alerts.overdueFollowUps + alerts.followUpsDueToday + alerts.accreditationsPending;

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
            aria-label="Notifications"
            title="Notifications"
            aria-haspopup="menu"
            aria-expanded={menu === "notifications"}
            onClick={() => toggleMenu("notifications")}
          >
            <Bell size={18} />
            {alertCount > 0 && (
              <span
                className={`absolute right-1.5 top-1.5 h-2 w-2 rounded-full ring-2 ring-white ${
                  alerts.overdueFollowUps > 0 ? "bg-danger" : "bg-brand"
                }`}
              />
            )}
          </button>
          {menu === "notifications" && (
            <MenuPanel width="w-80">
              <div className="flex items-center justify-between border-b border-line px-3 py-2">
                <p className="text-[13px] font-semibold text-ink">Action Items</p>
                <span className="text-[11px] font-medium text-ink-muted">
                  {alertCount > 0 ? `${alertCount} open` : "All clear"}
                </span>
              </div>
              {alertCount === 0 ? (
                <div className="px-3 py-6 text-center">
                  <Bell size={22} className="mx-auto mb-2 text-[#c9c7c5]" />
                  <p className="text-[13px] font-medium text-ink">You&rsquo;re all caught up</p>
                  <p className="mt-0.5 text-[11px] text-ink-muted">
                    Follow-ups due and pending accreditations appear here.
                  </p>
                </div>
              ) : (
                <div className="py-1">
                  {alerts.overdueFollowUps > 0 && (
                    <Link
                      href="/activities"
                      onClick={() => setMenu(null)}
                      className="shell-menu-item"
                    >
                      <AlertTriangle size={15} className="shrink-0 text-danger" />
                      <span className="flex-1">Overdue follow-ups</span>
                      <span className="badge badge-red">{alerts.overdueFollowUps}</span>
                    </Link>
                  )}
                  {alerts.followUpsDueToday > 0 && (
                    <Link
                      href="/activities"
                      onClick={() => setMenu(null)}
                      className="shell-menu-item"
                    >
                      <CalendarClock size={15} className="shrink-0 text-warning" />
                      <span className="flex-1">Follow-ups due today</span>
                      <span className="badge badge-yellow">{alerts.followUpsDueToday}</span>
                    </Link>
                  )}
                  {alerts.accreditationsPending > 0 && (
                    <Link
                      href="/companies?accreditation=UNDER_REVIEW"
                      onClick={() => setMenu(null)}
                      className="shell-menu-item"
                    >
                      <FileCheck2 size={15} className="shrink-0 text-brand" />
                      <span className="flex-1">Accreditations in review</span>
                      <span className="badge badge-blue">{alerts.accreditationsPending}</span>
                    </Link>
                  )}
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
        {children}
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
