import { describe, expect, it } from "vitest";
import {
  clampIntegerString,
  finalizeMoneyString,
  fmtMoney,
  formatDecimalForDisplay,
  normalizeDecimalString,
  normalizeIntegerString,
} from "./format-number";

describe("money and integer formatting/parsing helpers", () => {
  it("formats PHP currency with commas and always retains two centavo digits", () => {
    expect(fmtMoney(null)).toBe("—");
    expect(fmtMoney(undefined)).toBe("—");
    expect(fmtMoney("")).toBe("—");
    expect(fmtMoney(0)).toBe("₱0.00");
    expect(fmtMoney(1250000)).toBe("₱1,250,000.00");
    expect(fmtMoney(1250000.5)).toBe("₱1,250,000.50");
    expect(fmtMoney("98765.43")).toBe("₱98,765.43");
  });

  it("parses pasted formatted money strings cleanly", () => {
    expect(normalizeDecimalString("")).toBe("");
    expect(normalizeDecimalString("   ")).toBe("");
    expect(normalizeDecimalString("₱1,250,000.50")).toBe("1250000.50");
    expect(normalizeDecimalString("PHP 45,678.999")).toBe("45678.99");
    expect(normalizeDecimalString(".5")).toBe("0.5");
    expect(normalizeDecimalString("000123.40")).toBe("123.40");
    expect(normalizeDecimalString("-250.75", { allowNegative: true })).toBe("-250.75");
    expect(normalizeDecimalString("-250.75", { allowNegative: false })).toBe("250.75");
  });

  it("formats decimals with comma grouping for blurred input display", () => {
    expect(formatDecimalForDisplay("")).toBe("");
    expect(formatDecimalForDisplay("1250000.5")).toBe("1,250,000.50");
    expect(formatDecimalForDisplay("1000")).toBe("1,000.00");
    expect(formatDecimalForDisplay("1000", { padDecimals: false })).toBe("1,000");
  });

  it("normalizes finalized money values without trailing dots or grouping", () => {
    expect(finalizeMoneyString("₱1,234.")).toBe("1234");
    expect(finalizeMoneyString("1,234.5", { padDecimals: true })).toBe("1234.50");
    expect(finalizeMoneyString("")).toBe("");
  });

  it("parses pasted integers and enforces min/max bounds cleanly", () => {
    expect(normalizeIntegerString("")).toBe("");
    expect(normalizeIntegerString("1,250")).toBe("1250");
    expect(normalizeIntegerString("758.00")).toBe("758");
    expect(normalizeIntegerString("007")).toBe("7");
    expect(clampIntegerString("500", 1, 365)).toBe("365");
    expect(clampIntegerString("0", 1, 100)).toBe("1");
    expect(clampIntegerString("", 0, 100)).toBe("");
  });
});
