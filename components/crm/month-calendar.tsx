"use client";

import Link from "next/link";
import { ChevronRight, ChevronDown } from "lucide-react";
import { Badge } from "@/components/ui";

export interface CalendarEvent {
  id: string;
  /** Date-only ISO string or timestamp; rendered on its UTC calendar day. */
  date: string;
  title: string;
  subtitle?: string;
  href?: string;
  onClick?: () => void;
  tone?: string;
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const TONE_CLASS: Record<string, string> = {
  blue: "border-l-brand bg-[#eef4ff] text-[#014486]",
  green: "border-l-success bg-[#ebf7e6] text-[#1d6b34]",
  yellow: "border-l-[#b7791f] bg-[#fdf3e1] text-[#8a4b04]",
  red: "border-l-danger bg-[#fdecec] text-danger",
  purple: "border-l-[#6b46c1] bg-[#f3eefe] text-[#553c9a]",
  gray: "border-l-ink-muted bg-shell text-ink",
};

function dateKey(value: string): string {
  const match = value.match(/^(\d{4}-\d{2}-\d{2})/);
  if (match) return match[1];
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? "" : parsed.toISOString().slice(0, 10);
}

function monthLabel(month: Date): string {
  return month.toLocaleDateString("en-PH", { month: "long", year: "numeric" });
}

function buildCells(month: Date): { key: string; day: number; inMonth: boolean }[] {
  const year = month.getFullYear();
  const monthIndex = month.getMonth();
  const first = new Date(Date.UTC(year, monthIndex, 1));
  const startWeekday = first.getUTCDay();
  const daysInMonth = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  const cells: { key: string; day: number; inMonth: boolean }[] = [];
  const total = Math.ceil((startWeekday + daysInMonth) / 7) * 7;
  for (let i = 0; i < total; i++) {
    const d = new Date(Date.UTC(year, monthIndex, 1 - startWeekday + i));
    cells.push({
      key: d.toISOString().slice(0, 10),
      day: d.getUTCDate(),
      inMonth: d.getUTCMonth() === monthIndex,
    });
  }
  return cells;
}

export function MonthCalendar({
  month,
  onMonthChange,
  events,
  emptyHint,
}: {
  month: Date;
  onMonthChange: (next: Date) => void;
  events: CalendarEvent[];
  emptyHint?: string;
}) {
  const cells = buildCells(month);
  const todayKey = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Manila" });
  const byDay = new Map<string, CalendarEvent[]>();
  for (const event of events) {
    const key = dateKey(event.date);
    if (!key) continue;
    const list = byDay.get(key) ?? [];
    list.push(event);
    byDay.set(key, list);
  }

  const shiftMonth = (delta: number) => {
    onMonthChange(new Date(month.getFullYear(), month.getMonth() + delta, 1));
  };

  return (
    <div className="rounded-md border border-line bg-white">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3">
        <h2 className="m-0 text-[14px] font-semibold text-ink">{monthLabel(month)}</h2>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            aria-label="Previous month"
            className="btn btn-secondary btn-sm"
            onClick={() => shiftMonth(-1)}
          >
            <ChevronDown size={14} className="rotate-90" />
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => {
              const now = new Date();
              onMonthChange(new Date(now.getFullYear(), now.getMonth(), 1));
            }}
          >
            Today
          </button>
          <button
            type="button"
            aria-label="Next month"
            className="btn btn-secondary btn-sm"
            onClick={() => shiftMonth(1)}
          >
            <ChevronRight size={14} />
          </button>
        </div>
      </div>
      <div className="grid grid-cols-7 border-b border-line bg-shell text-center text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
        {WEEKDAYS.map((day) => (
          <div key={day} className="px-2 py-1.5">
            {day}
          </div>
        ))}
      </div>
      <div className="grid grid-cols-7">
        {cells.map((cell) => {
          const dayEvents = byDay.get(cell.key) ?? [];
          const isToday = cell.key === todayKey;
          return (
            <div
              key={cell.key}
              className={`min-h-[96px] border-b border-r border-line p-1.5 last:border-r-0 ${
                cell.inMonth ? "bg-white" : "bg-shell/60"
              }`}
            >
              <div
                className={`mb-1 inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-[11px] font-semibold ${
                  isToday ? "bg-brand text-white" : cell.inMonth ? "text-ink" : "text-ink-muted"
                }`}
              >
                {cell.day}
              </div>
              <div className="space-y-1">
                {dayEvents.slice(0, 4).map((event) => {
                  const tone = TONE_CLASS[event.tone || "blue"] || TONE_CLASS.blue;
                  const content = (
                    <>
                      <span className="block truncate font-semibold">{event.title}</span>
                      {event.subtitle && <span className="block truncate text-[10px] opacity-80">{event.subtitle}</span>}
                    </>
                  );
                  if (event.href) {
                    return (
                      <Link
                        key={event.id}
                        href={event.href}
                        className={`block rounded-sm border-l-2 px-1.5 py-0.5 text-[10px] leading-tight ${tone}`}
                        title={`${event.title}${event.subtitle ? ` — ${event.subtitle}` : ""}`}
                      >
                        {content}
                      </Link>
                    );
                  }
                  if (event.onClick) {
                    return (
                      <button
                        key={event.id}
                        type="button"
                        onClick={event.onClick}
                        className={`block w-full rounded-sm border-l-2 px-1.5 py-0.5 text-left text-[10px] leading-tight ${tone}`}
                        title={`${event.title}${event.subtitle ? ` — ${event.subtitle}` : ""}`}
                      >
                        {content}
                      </button>
                    );
                  }
                  return (
                    <div
                      key={event.id}
                      className={`rounded-sm border-l-2 px-1.5 py-0.5 text-[10px] leading-tight ${tone}`}
                    >
                      {content}
                    </div>
                  );
                })}
                {dayEvents.length > 4 && (
                  <Badge color="gray">+{dayEvents.length - 4} more</Badge>
                )}
              </div>
            </div>
          );
        })}
      </div>
      {events.length === 0 && emptyHint && (
        <p className="border-t border-line px-4 py-3 text-[12px] text-ink-muted">{emptyHint}</p>
      )}
    </div>
  );
}
