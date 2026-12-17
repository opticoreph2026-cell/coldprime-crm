import { describe, expect, it } from "vitest";
import { bidDeadlineCountdown, phDateKey, utcDateKey } from "./bid-deadline";

// 2026-12-17 12:00 Manila time (UTC+8)
const NOW = new Date("2026-12-17T04:00:00.000Z");

describe("bidDeadlineCountdown", () => {
  it("returns null for missing or invalid deadlines", () => {
    expect(bidDeadlineCountdown(null, NOW)).toBeNull();
    expect(bidDeadlineCountdown(undefined, NOW)).toBeNull();
    expect(bidDeadlineCountdown("not-a-date", NOW)).toBeNull();
    expect(bidDeadlineCountdown(new Date("invalid"), NOW)).toBeNull();
  });

  it("labels deadlines due today as urgent red", () => {
    expect(bidDeadlineCountdown("2026-12-17", NOW)).toEqual({
      days: 0,
      label: "Due today",
      tone: "red",
      urgent: true,
    });
  });

  it("labels 1 to 7 days as urgent yellow", () => {
    expect(bidDeadlineCountdown("2026-12-18", NOW)).toEqual({
      days: 1,
      label: "1 day left",
      tone: "yellow",
      urgent: true,
    });
    expect(bidDeadlineCountdown("2026-12-21", NOW)).toEqual({
      days: 4,
      label: "4 days left",
      tone: "yellow",
      urgent: true,
    });
    expect(bidDeadlineCountdown("2026-12-24", NOW)).toEqual({
      days: 7,
      label: "7 days left",
      tone: "yellow",
      urgent: true,
    });
  });

  it("labels more than 7 days as non-urgent blue", () => {
    expect(bidDeadlineCountdown("2026-12-25", NOW)).toEqual({
      days: 8,
      label: "8 days left",
      tone: "blue",
      urgent: false,
    });
  });

  it("labels past deadlines as overdue red", () => {
    expect(bidDeadlineCountdown("2026-12-16", NOW)).toEqual({
      days: -1,
      label: "Overdue by 1 day",
      tone: "red",
      urgent: true,
    });
    expect(bidDeadlineCountdown("2026-12-14", NOW)).toEqual({
      days: -3,
      label: "Overdue by 3 days",
      tone: "red",
      urgent: true,
    });
  });

  it("uses Asia/Manila calendar days for Date values", () => {
    // 2026-12-17 20:00 UTC is already 2026-12-18 04:00 in Manila.
    const lateUtc = new Date("2026-12-17T20:00:00.000Z");
    expect(phDateKey(lateUtc)).toBe("2026-12-18");
    expect(bidDeadlineCountdown("2026-12-18", lateUtc)?.label).toBe("Due today");
    expect(bidDeadlineCountdown("2026-12-17", lateUtc)?.label).toBe("Overdue by 1 day");
  });

  it("accepts ISO timestamps and Date instances for deadlines", () => {
    expect(bidDeadlineCountdown("2026-12-20T00:00:00.000Z", NOW)?.days).toBe(3);
    expect(bidDeadlineCountdown(new Date("2026-12-20T00:00:00.000Z"), NOW)?.days).toBe(3);
  });

  it("formats date keys in Manila and UTC", () => {
    expect(phDateKey(NOW)).toBe("2026-12-17");
    expect(utcDateKey(NOW)).toBe("2026-12-17");
    expect(utcDateKey(new Date("2026-12-17T20:00:00.000Z"))).toBe("2026-12-17");
  });
});
