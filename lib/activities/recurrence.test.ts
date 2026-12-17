import { describe, expect, it } from "vitest";
import { expandRecurrenceDates } from "./recurrence";

function localDate(year: number, monthIndex: number, day: number): Date {
  return new Date(year, monthIndex, day, 12, 0, 0, 0);
}

function dayKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(
    date.getDate()
  ).padStart(2, "0")}`;
}

describe("expandRecurrenceDates", () => {
  it("returns only the start when no rule is given or the rule is invalid", () => {
    const start = localDate(2026, 0, 15);
    expect(expandRecurrenceDates({ start })).toEqual([start]);
    expect(expandRecurrenceDates({ start, rule: null })).toEqual([start]);
    expect(expandRecurrenceDates({ start, rule: "yearly" })).toEqual([start]);
    expect(expandRecurrenceDates({ start, rule: "" })).toEqual([start]);
  });

  it("expands daily occurrences with the default cap of 25", () => {
    const start = localDate(2026, 0, 1);
    const dates = expandRecurrenceDates({ start, rule: "daily" });
    expect(dates).toHaveLength(25);
    expect(dayKey(dates[0])).toBe("2026-01-01");
    expect(dayKey(dates[1])).toBe("2026-01-02");
    expect(dayKey(dates[24])).toBe("2026-01-25");
  });

  it("respects the interval and stops after the until boundary", () => {
    const start = localDate(2026, 0, 1);
    const dates = expandRecurrenceDates({
      start,
      rule: "daily",
      interval: 2,
      until: localDate(2026, 0, 5),
    });
    expect(dates.map(dayKey)).toEqual(["2026-01-01", "2026-01-03", "2026-01-05"]);
  });

  it("treats a non-positive interval as 1", () => {
    const start = localDate(2026, 0, 1);
    const dates = expandRecurrenceDates({
      start,
      rule: "daily",
      interval: 0,
      maxOccurrences: 3,
    });
    expect(dates.map(dayKey)).toEqual(["2026-01-01", "2026-01-02", "2026-01-03"]);
  });

  it("expands weekly occurrences on the same weekday", () => {
    const start = localDate(2026, 0, 5);
    const dates = expandRecurrenceDates({
      start,
      rule: "weekly",
      interval: 2,
      maxOccurrences: 4,
    });
    expect(dates.map(dayKey)).toEqual([
      "2026-01-05",
      "2026-01-19",
      "2026-02-02",
      "2026-02-16",
    ]);
  });

  it("expands monthly occurrences on the same day of month", () => {
    const start = localDate(2026, 0, 15);
    const dates = expandRecurrenceDates({
      start,
      rule: "monthly",
      maxOccurrences: 4,
    });
    expect(dates.map(dayKey)).toEqual([
      "2026-01-15",
      "2026-02-15",
      "2026-03-15",
      "2026-04-15",
    ]);
  });

  it("caps occurrences at 100 even when a larger max is requested", () => {
    const start = localDate(2026, 0, 1);
    const dates = expandRecurrenceDates({
      start,
      rule: "daily",
      maxOccurrences: 500,
    });
    expect(dates).toHaveLength(100);
  });

  it("does not mutate the start date", () => {
    const start = localDate(2026, 0, 1);
    const originalTime = start.getTime();
    expandRecurrenceDates({ start, rule: "monthly", maxOccurrences: 6 });
    expect(start.getTime()).toBe(originalTime);
  });
});
