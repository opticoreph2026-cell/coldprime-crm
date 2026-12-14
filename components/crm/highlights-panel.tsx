import React from "react";

export interface HighlightItem {
  label: string;
  value: React.ReactNode;
  valueClassName?: string;
}

export function HighlightsPanel({ items }: { items: HighlightItem[] }) {
  return (
    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
      {items.map((item) => (
        <div key={item.label} className="rounded-md border border-line bg-white px-3 py-2.5">
          <p className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">
            {item.label}
          </p>
          <div className={`mt-0.5 truncate text-[13px] font-medium ${item.valueClassName || "text-ink"}`}>
            {item.value}
          </div>
        </div>
      ))}
    </div>
  );
}
