"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  LayoutGrid,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  X,
} from "lucide-react";
import { isTabActive, type AppDefinition } from "@/lib/apps";

export interface AppSidebarProps {
  apps: AppDefinition[];
  activeApp: AppDefinition;
  pathname: string;
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onOpenLauncher?: () => void;
  setupHref?: string | null;
}

export function AppSidebar({
  apps,
  activeApp,
  pathname,
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
  onOpenLauncher,
  setupHref,
}: AppSidebarProps) {
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(() => ({
    [activeApp.id]: true,
  }));

  useEffect(() => {
    setOpenGroups((prev) => (prev[activeApp.id] ? prev : { ...prev, [activeApp.id]: true }));
  }, [activeApp.id]);

  function toggleGroup(id: string) {
    setOpenGroups((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  const navContent = (isMobile: boolean) => {
    const isCollapsed = !isMobile && collapsed;
    return (
      <div className="flex h-full flex-col bg-white">
        {/* Brand + collapse row */}
        <div
          className={`flex h-12 shrink-0 items-center border-b border-line ${
            isCollapsed ? "justify-center px-2" : "justify-between px-3"
          }`}
        >
          <Link
            href="/dashboard"
            onClick={isMobile ? onCloseMobile : undefined}
            className="flex min-w-0 items-center gap-2 focus:outline-none"
            title="Coldprime CRM"
          >
            <Image
              src="/brand/coldprime-logo.png"
              alt="Coldprime CRM"
              width={24}
              height={24}
              unoptimized
              className="h-6 w-6 shrink-0 object-contain"
            />
            {!isCollapsed && (
              <div className="flex min-w-0 flex-col leading-none">
                <span className="truncate text-[13px] font-bold tracking-tight text-ink">
                  COLDPRIME
                </span>
                <span className="text-[10px] font-semibold uppercase tracking-[0.08em] text-muted">
                  Sales &amp; Ops CRM
                </span>
              </div>
            )}
          </Link>

          {isMobile ? (
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Close navigation menu"
              className="flex h-8 w-8 items-center justify-center rounded-md text-muted hover:bg-canvas hover:text-ink"
            >
              <X className="h-4 w-4" />
            </button>
          ) : (
            !isCollapsed && (
              <button
                type="button"
                onClick={onToggleCollapse}
                aria-label="Collapse sidebar"
                title="Collapse sidebar"
                className="flex h-7 w-7 items-center justify-center rounded-md text-muted transition-colors hover:bg-canvas hover:text-ink"
              >
                <PanelLeftClose className="h-4 w-4" />
              </button>
            )
          )}
        </div>

        {/* Navigation groups */}
        <nav
          aria-label="Primary navigation"
          className="flex-1 space-y-1 overflow-y-auto px-2 py-2.5"
        >
          {isCollapsed && !isMobile && (
            <button
              type="button"
              onClick={onToggleCollapse}
              aria-label="Expand sidebar"
              title="Expand sidebar"
              className="mb-1 flex h-9 w-full items-center justify-center rounded-md text-muted transition-colors hover:bg-canvas hover:text-ink"
            >
              <PanelLeftOpen className="h-4 w-4" />
            </button>
          )}

          {apps.map((app) => {
            const Icon = app.icon;
            const isAppActive = activeApp.id === app.id;
            const visibleTabs = app.tabs.filter((t) => !t.planned);
            const isSingleTarget = visibleTabs.length <= 1;

            if (isCollapsed) {
              return (
                <Link
                  key={app.id}
                  href={app.defaultHref}
                  title={app.label}
                  aria-label={app.label}
                  className={`flex h-9 w-full items-center justify-center rounded-md transition-colors ${
                    isAppActive
                      ? "bg-[#eef2ff] text-[#1e3a8a]"
                      : "text-muted hover:bg-canvas hover:text-ink"
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                </Link>
              );
            }

            if (isSingleTarget) {
              const targetHref = visibleTabs[0]?.href ?? app.defaultHref;
              const active = isTabActive(targetHref, pathname);
              return (
                <Link
                  key={app.id}
                  href={targetHref}
                  onClick={isMobile ? onCloseMobile : undefined}
                  className={`flex h-8.5 items-center gap-2.5 rounded-md px-2.5 text-[13px] transition-colors ${
                    active
                      ? "bg-[#eef2ff] font-semibold text-[#1e3a8a]"
                      : "font-medium text-ink-2 hover:bg-canvas hover:text-ink"
                  }`}
                >
                  <Icon
                    className={`h-4 w-4 shrink-0 ${
                      active ? "text-[#1e3a8a]" : "text-muted"
                    }`}
                  />
                  <span className="truncate">{app.label}</span>
                </Link>
              );
            }

            const isOpen = !!openGroups[app.id];
            return (
              <div key={app.id} className="space-y-0.5 pt-1 first:pt-0">
                <button
                  type="button"
                  onClick={() => toggleGroup(app.id)}
                  aria-expanded={isOpen}
                  className={`flex h-8 w-full items-center justify-between rounded-md px-2.5 text-[12px] font-semibold transition-colors ${
                    isAppActive
                      ? "text-[#1e3a8a] hover:bg-[#eef2ff]/60"
                      : "text-muted hover:bg-canvas hover:text-ink"
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <Icon
                      className={`h-3.5 w-3.5 shrink-0 ${
                        isAppActive ? "text-[#1e3a8a]" : "text-muted"
                      }`}
                    />
                    <span className="truncate uppercase tracking-[0.04em] text-[11px]">
                      {app.label}
                    </span>
                  </span>
                  {isOpen ? (
                    <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted" />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted" />
                  )}
                </button>

                {isOpen && (
                  <div className="space-y-0.5 pl-3">
                    {visibleTabs.map((tab) => {
                      const active = isTabActive(tab.href, pathname);
                      return (
                        <Link
                          key={tab.id}
                          href={tab.href}
                          onClick={isMobile ? onCloseMobile : undefined}
                          className={`relative flex h-8 items-center rounded-md px-2.5 text-[13px] transition-colors ${
                            active
                              ? "bg-[#eef2ff] font-medium text-[#1e3a8a]"
                              : "text-ink-2 hover:bg-canvas hover:text-ink"
                          }`}
                        >
                          {active && (
                            <span
                              aria-hidden="true"
                              className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r bg-[#1e3a8a]"
                            />
                          )}
                          <span className="truncate">{tab.label}</span>
                        </Link>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </nav>

        {/* Bottom utilities */}
        {(setupHref || onOpenLauncher) && (
          <div className="shrink-0 space-y-1 border-t border-line p-2">
            {onOpenLauncher && (
              <button
                type="button"
                onClick={() => {
                  onOpenLauncher();
                  if (isMobile) onCloseMobile();
                }}
                title="All Modules"
                className={`flex h-8 w-full items-center rounded-md text-[12px] font-medium text-muted transition-colors hover:bg-canvas hover:text-ink ${
                  isCollapsed ? "justify-center px-0" : "gap-2.5 px-2.5"
                }`}
              >
                <LayoutGrid className="h-3.5 w-3.5 shrink-0" />
                {!isCollapsed && <span>All Modules</span>}
              </button>
            )}
            {setupHref && (
              <Link
                href={setupHref}
                onClick={isMobile ? onCloseMobile : undefined}
                title="Setup & Admin"
                className={`flex h-8 w-full items-center rounded-md text-[12px] font-medium transition-colors ${
                  isTabActive("/admin", pathname) || isTabActive("/users", pathname)
                    ? "bg-[#eef2ff] text-[#1e3a8a]"
                    : "text-muted hover:bg-canvas hover:text-ink"
                } ${isCollapsed ? "justify-center px-0" : "gap-2.5 px-2.5"}`}
              >
                <Settings className="h-3.5 w-3.5 shrink-0" />
                {!isCollapsed && <span>Setup &amp; Admin</span>}
              </Link>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <>
      {/* Desktop persistent collapsible rail */}
      <aside
        aria-label="Workspace sidebar"
        className={`hidden shrink-0 border-r border-line bg-white transition-[width] duration-150 ease-out lg:block ${
          collapsed ? "w-[56px]" : "w-[228px]"
        }`}
      >
        {navContent(false)}
      </aside>

      {/* Mobile slide-over drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation menu">
          <div
            className="fixed inset-0 bg-ink/40 backdrop-blur-[1px]"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 flex h-full w-[256px] max-w-[82vw] flex-col border-r border-line bg-white shadow-xl">
            {navContent(true)}
          </aside>
        </div>
      )}
    </>
  );
}
