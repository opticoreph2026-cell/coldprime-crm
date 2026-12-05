import { describe, expect, it } from "vitest";
import {
  add,
  compare,
  divide,
  formatDecimal,
  fromInt,
  grossUp,
  multiply,
  parseDecimal,
  parseMoneyToCentavos,
  percentOf,
  roundTo,
  subtract,
} from "./decimal";
import { amountInWords } from "./words";
import { hashString, stableStringify } from "./hash";

describe("decimal arithmetic", () => {
  it("parses and formats exact decimals", () => {
    expect(formatDecimal(parseDecimal("1234.5"))).toBe("1234.50");
    expect(formatDecimal(parseDecimal("-0.005"))).toBe("-0.01");
    expect(formatDecimal(parseDecimal("0"))).toBe("0.00");
  });

  it("rounds half away from zero", () => {
    expect(formatDecimal(roundTo(parseDecimal("2.5"), 0), 0)).toBe("3");
    expect(formatDecimal(roundTo(parseDecimal("-2.5"), 0), 0)).toBe("-3");
    expect(formatDecimal(roundTo(parseDecimal("2.49"), 1), 1)).toBe("2.5");
  });

  it("adds, subtracts, multiplies and divides without binary floats", () => {
    expect(formatDecimal(add(parseDecimal("0.1"), parseDecimal("0.2")))).toBe("0.30");
    expect(formatDecimal(subtract(parseDecimal("1.00"), parseDecimal("0.99")))).toBe("0.01");
    expect(formatDecimal(multiply(parseDecimal("3"), parseDecimal("1.25")))).toBe("3.75");
    expect(formatDecimal(divide(parseDecimal("1"), parseDecimal("3")))).toBe("0.33");
  });

  it("computes percentages and gross-ups", () => {
    expect(formatDecimal(percentOf(parseDecimal("100"), 1200))).toBe("12.00");
    expect(formatDecimal(percentOf(parseDecimal("100"), 2500))).toBe("25.00");
    expect(formatDecimal(grossUp(parseDecimal("100"), 4500))).toBe("181.82");
    expect(formatDecimal(grossUp(parseDecimal("100"), 6000))).toBe("250.00");
  });

  it("converts money to integer centavos", () => {
    expect(parseMoneyToCentavos("100.005")).toBe(BigInt(10001));
    expect(parseMoneyToCentavos("-100.005")).toBe(BigInt(-10001));
    expect(parseMoneyToCentavos("0")).toBe(BigInt(0));
  });

  it("compares values across scales", () => {
    expect(compare(parseDecimal("1.0"), parseDecimal("1.00"))).toBe(0);
    expect(compare(parseDecimal("1.01"), parseDecimal("1.00"))).toBe(1);
    expect(compare(parseDecimal("0.99"), parseDecimal("1.00"))).toBe(-1);
  });
});

describe("amount in words", () => {
  it("renders pesos and centavos", () => {
    expect(amountInWords(parseDecimal("0"))).toBe("Zero Pesos");
    expect(amountInWords(parseDecimal("1"))).toBe("One Peso");
    expect(amountInWords(parseDecimal("25.5"))).toBe(
      "Twenty-Five Pesos and Fifty Centavos"
    );
    expect(amountInWords(parseDecimal("1234.56"))).toBe(
      "One Thousand Two Hundred Thirty-Four Pesos and Fifty-Six Centavos"
    );
    expect(amountInWords(parseDecimal("1000000"))).toBe("One Million Pesos");
    expect(amountInWords(parseDecimal("-1.01"))).toBe("Minus One Peso and One Centavo");
  });
});

describe("profile hashing", () => {
  it("is stable across key order", () => {
    const left = { b: 2, a: 1, nested: { y: 2, x: 1 } };
    const right = { a: 1, nested: { x: 1, y: 2 }, b: 2 };
    expect(stableStringify(left)).toBe(stableStringify(right));
    expect(hashString(stableStringify(left))).toBe(hashString(stableStringify(right)));
  });

  it("changes when a value changes", () => {
    expect(hashString("a")).not.toBe(hashString("b"));
  });
});

describe("integer helpers", () => {
  it("keeps zero exact", () => {
    expect(formatDecimal(fromInt(0))).toBe("0.00");
  });
});
