"use client";

import type { ReactNode } from "react";

export interface RecordTabItem {
  id: string;
  label: string;
  count?: number;
  icon?: ReactNode;
}

export interface RecordTabsProps {
  tabs: RecordTabItem[];
  activeTab: string;
  onChange: (id: string) => void;
  rightSlot?: ReactNode;
  className?: string;
}

export function RecordTabs({
  tabs,
  activeTab,
  onChange,
  rightSlot,
  className = "",
}: RecordTabsProps) {
  return (
    <div
      className={`flex flex-wrap items-center justify-between gap-2 border-b border-line bg-white px-4 pt-1 sm:px-5 ${className}`}
    >
      <div role="tablist" className="flex min-w-0 items-center gap-1 overflow-x-auto">
        {tabs.map((tab) => {
          const active = tab.id === activeTab;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onChange(tab.id)}
              className={`relative flex shrink-0 items-center gap-1.5 px-3 py-2.5 text-[13px] transition-colors ${
                active
                  ? "font-semibold text-[#1e3a8a]"
                  : "font-medium text-muted hover:text-ink"
              }`}
            >
              {tab.icon}
              <span>{tab.label}</span>
              {typeof tab.count === "number" && (
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold tabular-nums ${
                    active ? "bg-[#eef2ff] text-[#1e3a8a]" : "bg-canvas text-muted"
                  }`}
                >
                  {tab.count}
                </span>
              )}
              {active && (
                <span
                  aria-hidden="true"
                  className="absolute right-1.5 bottom-0 left-1.5 h-[2px] rounded-t bg-[#1e3a8a]"
                />
              )}
            </button>
          );
        })}
      </div>
      {rightSlot && <div className="pb-1.5">{rightSlot}</div>}
    </div>
  );
}
