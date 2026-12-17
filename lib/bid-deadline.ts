// Bid-deadline countdown math shared by list badges, detail badges and the
// bid calendar. Pure functions only (no React / Prisma imports).

export type CountdownTone = "gray" | "blue" | "yellow" | "red" | "green";

export interface BidCountdown {
  /** Whole calendar days from today (Asia/Manila) to the deadline. Negative = overdue. */
  days: number;
  label: string;
  tone: CountdownTone;
  urgent: boolean;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** YYYY-MM-DD for a timestamp expressed in Asia/Manila (PH business time). */
export function phDateKey(value: Date): string {
  return value.toLocaleDateString("en-CA", { timeZone: "Asia/Manila" });
}

/** YYYY-MM-DD for a date-only field stored as UTC midnight. */
export function utcDateKey(value: Date): string {
  return value.toISOString().slice(0, 10);
}

function parseDateKey(key: string): number {
  const [year, month, day] = key.split("-").map((part) => Number.parseInt(part, 10));
  return Date.UTC(year, (month || 1) - 1, day || 1);
}

function deadlineKey(value: string | Date): string | null {
  if (typeof value === "string") {
    const match = value.match(/^(\d{4}-\d{2}-\d{2})/);
    if (match) return match[1];
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) return null;
    return utcDateKey(parsed);
  }
  if (Number.isNaN(value.getTime())) return null;
  return utcDateKey(value);
}

/**
 * Countdown badge for a bid deadline. Returns null when no deadline is set.
 * `now` is injectable for deterministic tests.
 */
export function bidDeadlineCountdown(
  deadline: string | Date | null | undefined,
  now: Date = new Date()
): BidCountdown | null {
  if (!deadline) return null;
  const key = deadlineKey(deadline);
  if (!key) return null;
  const todayKey = phDateKey(now);
  const days = Math.round((parseDateKey(key) - parseDateKey(todayKey)) / DAY_MS);

  if (days < 0) {
    const overdue = Math.abs(days);
    return {
      days,
      label: `Overdue by ${overdue} day${overdue === 1 ? "" : "s"}`,
      tone: "red",
      urgent: true,
    };
  }
  if (days === 0) {
    return { days, label: "Due today", tone: "red", urgent: true };
  }
  if (days === 1) {
    return { days, label: "1 day left", tone: "yellow", urgent: true };
  }
  if (days <= 7) {
    return { days, label: `${days} days left`, tone: "yellow", urgent: true };
  }
  return { days, label: `${days} days left`, tone: "blue", urgent: false };
}
