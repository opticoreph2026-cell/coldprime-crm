import { describe, expect, it } from "vitest";
import { validateQuote } from "./linter";
import { profileHash } from "./hash";
import type { PricingProfile, QuoteLine } from "./types";

const baseProfile: PricingProfile = {
  currency: "PHP",
  quoteDate: "2026-12-05",
  vatRateBps: 1200,
  vatDisplayMode: "exclusive",
  applyClientDiscount: true,
  extraDiscount: "0.00",
  roundingMode: "centavo-per-line",
  sections: [{ id: "s1", name: "Section 1", order: 1 }],
  categories: [
    {
      category: "A. EQUIPMENT",
      order: 1,
      materialMarkupBps: 0,
      laborMarkupBps: 6000,
      isEquipment: true,
    },
    {
      category: "Materials",
      order: 2,
      materialMarkupBps: 5000,
      laborMarkupBps: 6000,
      isEquipment: false,
    },
  ],
  equipmentDiscounts: [
    { equipmentType: "VRV", vendorDiscountBps: 6000, clientDiscountBps: 4000 },
  ],
  units: ["unit", "lot", "m"],
};

function validLine(overrides: Partial<QuoteLine> = {}): QuoteLine {
  return {
    id: "L1",
    section: "Section 1",
    category: "A. EQUIPMENT",
    description: "Test line",
    quantity: "1",
    unit: "unit",
    equipmentType: "VRV",
    internalMaterialUnitCost: "100.00",
    internalLaborUnitCost: "10.00",
    supplier: "Vendor",
    leadTimeDays: 7,
    ...overrides,
  };
}

function codes(overrides: Partial<QuoteLine> = {}, profile: PricingProfile = baseProfile): string[] {
  return validateQuote({ profile, lines: [validLine(overrides)] }).map((item) => item.code);
}

describe("quotation linter", () => {
  it("passes a clean quote without blocking findings", () => {
    const findings = validateQuote({ profile: baseProfile, lines: [validLine()] });
    expect(findings.filter((item) => item.blocking)).toEqual([]);
    expect(findings.map((item) => item.code)).not.toContain("L-01");
  });

  it("flags missing section, category and description", () => {
    expect(codes({ section: "Missing" })).toContain("L-02");
    expect(codes({ category: "Missing" })).toContain("L-02");
    expect(codes({ description: "   " })).toContain("L-02");
  });

  it("flags equipment lines without a usable type", () => {
    expect(codes({ equipmentType: undefined })).toContain("L-03");
    expect(codes({ equipmentType: "CHILLER" })).toContain("L-03");
  });

  it("flags non-numeric input as L-04", () => {
    const findings = validateQuote({
      profile: baseProfile,
      lines: [validLine({ quantity: "one" })],
    });
    const finding = findings.find((item) => item.code === "L-04");
    expect(finding?.blocking).toBe(true);
    expect(finding?.lineId).toBe("L1");
  });

  it("keeps qty 0 and no-price findings as warnings", () => {
    for (const overrides of [
      { quantity: "0" },
      { internalMaterialUnitCost: "0.00", internalLaborUnitCost: "0.00" },
    ]) {
      const findings = validateQuote({
        profile: baseProfile,
        lines: [validLine(overrides)],
      });
      const finding = findings.find((item) => item.code === "L-05");
      expect(finding?.severity).toBe("warning");
      expect(finding?.blocking).toBe(false);
    }
  });

  it("marks Excel capacity checks as advisory", () => {
    const lines = Array.from({ length: 1701 }, (_, index) =>
      validLine({ id: `L${index}` })
    );
    const findings = validateQuote({ profile: baseProfile, lines });
    expect(findings.find((item) => item.code === "L-06")?.severity).toBe("advisory");
    expect(findings.find((item) => item.code === "L-06")?.blocking).toBe(false);
  });

  it("flags a client price below internal cost", () => {
    const findings = validateQuote({
      profile: baseProfile,
      lines: [validLine({ quantity: "-1", internalLaborUnitCost: "0.00" })],
    });
    expect(findings.find((item) => item.code === "L-12")?.blocking).toBe(true);
    expect(findings.find((item) => item.code === "L-16")?.severity).toBe("warning");
    expect(findings.find((item) => item.code === "L-01")?.blocking).toBe(true);
  });

  it("flags units outside the allowed list", () => {
    expect(codes({ unit: "bogus" })).toContain("L-14");
  });

  it("flags a line priced against another profile hash", () => {
    expect(codes({ pricingProfileHash: "old-hash" })).toContain("L-15");
    expect(codes({ pricingProfileHash: profileHash(baseProfile) })).not.toContain("L-15");
  });

  it("flags expired price-book entries", () => {
    const profile: PricingProfile = {
      ...baseProfile,
      priceBookEntries: [
        {
          id: "pb-old",
          itemMasterId: "ITEM-OLD",
          equipmentType: "VRV",
          netUnitPrice: "90.00",
          vendorDiscountBps: 6000,
          clientDiscountBps: 4000,
          effectiveFrom: "2025-01-01",
          effectiveTo: "2025-12-31",
        },
      ],
    };
    const findings = validateQuote({
      profile,
      lines: [validLine({ itemMasterId: "ITEM-OLD" })],
    });
    expect(findings.find((item) => item.code === "L-17")?.blocking).toBe(true);
  });

  it("warns when supplier or lead time is missing", () => {
    expect(codes({ supplier: "" })).toContain("L-18");
    expect(codes({ leadTimeDays: 0 })).toContain("L-18");
  });

  it("checks phase 3b procurement totals only when supplied", () => {
    const input = { profile: baseProfile, lines: [validLine()] };
    expect(validateQuote(input).map((item) => item.code)).not.toContain("L-11");
    const findings = validateQuote(input, { procurementMaterialTotal: "1.00" });
    expect(findings.find((item) => item.code === "L-11")?.blocking).toBe(true);
  });
});
