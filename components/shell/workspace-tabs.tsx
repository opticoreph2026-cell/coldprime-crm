"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { CRM_OBJECT_LIST, resolveRouteLabel } from "@/lib/objects";

export interface WorkspaceTab {
  path: string;
  label: string;
  pinned?: boolean;
}

const STORAGE_KEY = "cp_workspace_tabs_v1";
const MAX_TABS = 8;
const HOME_TAB: WorkspaceTab = { path: "/dashboard", label: "Home", pinned: true };

function readStoredTabs(): WorkspaceTab[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [HOME_TAB];
    const parsed = JSON.parse(raw) as WorkspaceTab[];
    if (!Array.isArray(parsed) || parsed.length === 0) return [HOME_TAB];
    const hasHome = parsed.some((t) => t.path === HOME_TAB.path);
    return hasHome ? parsed.slice(0, MAX_TABS) : [HOME_TAB, ...parsed].slice(0, MAX_TABS);
  } catch {
    return [HOME_TAB];
  }
}

function writeStoredTabs(tabs: WorkspaceTab[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(tabs));
  } catch {
    // Ignore storage quota / private mode failures.
  }
}

export function WorkspaceTabs() {
  const pathname = usePathname();
  const router = useRouter();
  const [tabs, setTabs] = useState<WorkspaceTab[]>([HOME_TAB]);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    setTabs(readStoredTabs());
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated || !pathname || pathname === "/login") return;

    const initialLabel = resolveRouteLabel(pathname);
    setTabs((prev) => {
      const existing = prev.find((t) => t.path === pathname);
      if (existing) return prev;

      const next = [...prev, { path: pathname, label: initialLabel }];
      if (next.length > MAX_TABS) {
        const dropIdx = next.findIndex((t) => !t.pinned && t.path !== pathname);
        if (dropIdx >= 0) next.splice(dropIdx, 1);
      }
      writeStoredTabs(next);
      return next;
    });
  }, [pathname, hydrated]);

  // For object detail pages (/companies/[id], /leads/[id], etc.), pick up the record title once rendered.
  useEffect(() => {
    if (!hydrated || !pathname) return;
    const isDetailRoute = CRM_OBJECT_LIST.some(
      (obj) => obj.detailHrefPrefix && pathname.startsWith(obj.detailHrefPrefix)
    );
    if (!isDetailRoute) return;

    const timer = setTimeout(() => {
      const heading = document.querySelector("#main-content h1")?.textContent?.trim();
      if (!heading || heading.length > 60) return;
      setTabs((prev) => {
        const target = prev.find((t) => t.path === pathname);
        if (!target || target.label === heading) return prev;
        const next = prev.map((t) => (t.path === pathname ? { ...t, label: heading } : t));
        writeStoredTabs(next);
        return next;
      });
    }, 350);

    return () => clearTimeout(timer);
  }, [pathname, hydrated]);

  const closeTab = (e: React.MouseEvent, path: string) => {
    e.preventDefault();
    e.stopPropagation();
    const idx = tabs.findIndex((t) => t.path === path);
    const next = tabs.filter((t) => t.path !== path);
    const safeNext = next.length > 0 ? next : [HOME_TAB];
    setTabs(safeNext);
    writeStoredTabs(safeNext);

    if (pathname === path) {
      const fallback = safeNext[Math.max(0, idx - 1)] ?? safeNext[0];
      router.push(fallback.path);
    }
  };

  const resetTabs = () => {
    const keep = pathname === HOME_TAB.path
      ? [HOME_TAB]
      : [HOME_TAB, { path: pathname, label: resolveRouteLabel(pathname) }];
    setTabs(keep);
    writeStoredTabs(keep);
  };

  if (!hydrated) return null;

  return (
    <nav
      aria-label="Open workspace tabs"
      className="no-scrollbar flex h-8 shrink-0 items-center gap-1 overflow-x-auto border-b border-line bg-[#fafaf9] px-2"
    >
      {tabs.map((tab) => {
        const active = pathname === tab.path;
        return (
          <div
            key={tab.path}
            className={`group inline-flex h-6 max-w-[190px] shrink-0 items-center gap-1 rounded border text-[11px] transition-colors ${
              active
                ? "border-line bg-white font-semibold text-brand shadow-[0_1px_1px_rgba(0,0,0,0.04)]"
                : "border-transparent text-ink-muted hover:border-line hover:bg-white/70 hover:text-ink"
            }`}
          >
            <Link
              href={tab.path}
              aria-current={active ? "page" : undefined}
              className={`min-w-0 truncate py-0.5 pl-2 no-underline ${tab.pinned ? "pr-2" : "pr-0.5"} ${
                active ? "text-brand" : "text-inherit"
              }`}
            >
              {tab.label}
            </Link>
            {!tab.pinned && (
              <button
                type="button"
                aria-label={`Close ${tab.label} tab`}
                onClick={(e) => closeTab(e, tab.path)}
                className="mr-1 rounded p-0.5 text-ink-muted opacity-75 hover:bg-shell hover:text-ink hover:opacity-100"
              >
                <X size={11} />
              </button>
            )}
          </div>
        );
      })}
      {tabs.length > 2 && (
        <button
          type="button"
          onClick={resetTabs}
          className="ml-auto shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium text-ink-muted hover:bg-shell hover:text-ink"
          title="Close other workspace tabs"
        >
          Clear tabs
        </button>
      )}
    </nav>
  );
}
