export type RecurrenceRule = "daily" | "weekly" | "monthly";

function addInterval(base: Date, rule: RecurrenceRule, interval: number, step: number): Date {
  const next = new Date(base.getTime());
  if (rule === "daily") {
    next.setDate(next.getDate() + interval * step);
  } else if (rule === "weekly") {
    next.setDate(next.getDate() + 7 * interval * step);
  } else {
    next.setMonth(next.getMonth() + interval * step);
  }
  return next;
}

/**
 * Expand a recurring task/event into occurrence dates (starting with the
 * first occurrence). Bounded so a malformed rule cannot generate unbounded
 * rows.
 */
export function expandRecurrenceDates(params: {
  start: Date;
  rule?: string | null;
  interval?: number | null;
  until?: Date | null;
  maxOccurrences?: number;
}): Date[] {
  const { start } = params;
  const rule = params.rule as RecurrenceRule | null | undefined;
  if (!rule || !["daily", "weekly", "monthly"].includes(rule)) return [start];
  const interval = Math.max(1, params.interval || 1);
  const until = params.until ?? null;
  const max = Math.min(params.maxOccurrences ?? 25, 100);
  const dates: Date[] = [start];
  for (let step = 1; step < max; step++) {
    const next = addInterval(start, rule, interval, step);
    if (until && next.getTime() > until.getTime()) break;
    dates.push(next);
  }
  return dates;
}
