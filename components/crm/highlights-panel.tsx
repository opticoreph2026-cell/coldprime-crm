import React from "react";

export interface HighlightItem {
  label: string;
  value: React.ReactNode;
  valueClassName?: string;
}

export function HighlightsPanel({ items }: { items: HighlightItem[] }) {
  return (
    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-[repeat(auto-fit,minmax(140px,1fr))]">
      {items.map((item) => (
        <div
          key={item.label}
          className="rounded-lg border border-line bg-white px-3.5 py-2.5 shadow-[0_1px_2px_rgba(17,24,39,0.03)]"
        >
          <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
            {item.label}
          </p>
          <div
            className={`mt-1 truncate text-[13.5px] font-semibold tabular-nums ${
              item.valueClassName || "text-ink"
            }`}
          >
            {item.value}
          </div>
        </div>
      ))}
    </div>
  );
}
