import { describe, expect, it } from "vitest";
import { priceQuote } from "./engine";
import { validateQuote } from "./linter";
import { projectClientQuote, projectInternalQuote } from "./dto";
import { syntheticLines, syntheticProfile } from "./fixtures/synthetic-quote";
import type { PricingProfile, QuoteLine } from "./types";

function profile(overrides: Partial<PricingProfile> = {}): PricingProfile {
  return {
    currency: "PHP",
    quoteDate: "2026-12-05",
    vatRateBps: 1200,
    vatDisplayMode: "exclusive",
    applyClientDiscount: true,
    extraDiscount: "0.00",
    roundingMode: "centavo-per-line",
    sections: [{ id: "sec-1", name: "Section 1", order: 1 }],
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
      { equipmentType: "SPLIT - RA", vendorDiscountBps: 4500, clientDiscountBps: 2500 },
    ],
    units: ["unit", "lot", "m"],
    ...overrides,
  };
}

function line(overrides: Partial<QuoteLine>): QuoteLine {
  return {
    id: "L1",
    section: "Section 1",
    category: "A. EQUIPMENT",
    description: "Test line",
    quantity: "1",
    unit: "unit",
    internalMaterialUnitCost: "100.00",
    internalLaborUnitCost: "10.00",
    supplier: "Vendor",
    leadTimeDays: 7,
    ...overrides,
  };
}

describe("priceQuote", () => {
  it("prices equipment and materials with equipment-only discount", () => {
    const result = priceQuote({
      profile: profile(),
      lines: [
        line({ id: "EQ", equipmentType: "VRV" }),
        line({
          id: "MAT",
          category: "Materials",
          quantity: "2",
          internalMaterialUnitCost: "50.00",
          internalLaborUnitCost: "20.00",
          unit: "lot",
        }),
      ],
    });

    const equipment = result.lines.find((item) => item.lineId === "EQ");
    const material = result.lines.find((item) => item.lineId === "MAT");
    expect(equipment?.client.materialUnit).toBe("250.00");
    expect(equipment?.client.discount).toBe("100.00");
    expect(equipment?.client.total).toBe("166.00");
    expect(equipment?.margin).toBe("56.00");
    expect(material?.client.materialUnit).toBe("75.00");
    expect(material?.client.discount).toBe("0.00");
    expect(material?.client.total).toBe("214.00");

    expect(result.totals.internalTotal).toBe("250.00");
    expect(result.totals.clientTotalBeforeDiscount).toBe("480.00");
    expect(result.totals.equipmentDiscount).toBe("100.00");
    expect(result.totals.netExclusive).toBe("380.00");
    expect(result.totals.vat).toBe("45.60");
    expect(result.totals.grossInclusive).toBe("425.60");
    expect(result.totals.margin).toBe("130.00");
    expect(result.totals.amountInWordsExclusive).toBe("Three Hundred Eighty Pesos");
    expect(result.totals.amountInWordsInclusive).toBe(
      "Four Hundred Twenty-Five Pesos and Sixty Centavos"
    );
  });

  it("turns off both the per-line and extra discount when B24 is No", () => {
    const result = priceQuote({
      profile: profile({ applyClientDiscount: false, extraDiscount: "50.00" }),
      lines: [line({ equipmentType: "VRV" })],
    });

    expect(result.totals.equipmentDiscount).toBe("0.00");
    expect(result.totals.extraDiscount).toBe("0.00");
    expect(result.totals.totalDiscount).toBe("0.00");
    expect(result.totals.netExclusive).toBe("266.00");
    expect(result.totals.vat).toBe("31.92");
    expect(result.totals.grossInclusive).toBe("297.92");
  });

  it("produces a centavo difference between production and legacy rounding", () => {
    const input = {
      profile: profile(),
      lines: [
        line({
          equipmentType: "SPLIT - RA",
          internalMaterialUnitCost: "100.005",
          internalLaborUnitCost: "0.00",
        }),
      ],
    };
    const production = priceQuote(input);
    const legacy = priceQuote({
      ...input,
      profile: { ...input.profile, roundingMode: "legacy-unrounded" },
    });

    expect(production.lines[0].client.materialUnit).toBe("181.84");
    expect(production.lines[0].client.discount).toBe("45.46");
    expect(production.lines[0].client.total).toBe("136.38");
    expect(legacy.lines[0].client.total).toBe("136.37");
  });

  it("rounds internal unit cost before the line total", () => {
    const input = {
      profile: profile(),
      lines: [
        line({
          category: "Materials",
          quantity: "3",
          internalMaterialUnitCost: "100.005",
          internalLaborUnitCost: "0.00",
        }),
      ],
    };
    const production = priceQuote(input);
    const legacy = priceQuote({
      ...input,
      profile: { ...input.profile, roundingMode: "legacy-unrounded" },
    });

    expect(production.lines[0].internal.materialUnit).toBe("100.01");
    expect(production.lines[0].internal.materialTotal).toBe("300.03");
    expect(legacy.lines[0].internal.materialTotal).toBe("300.02");
  });

  it("uses the price-book net price and discount before the type table", () => {
    const result = priceQuote({
      profile: profile({
        priceBookEntries: [
          {
            id: "pb-1",
            itemMasterId: "ITEM-1",
            vendorId: "VENDOR-1",
            brand: "Daikin",
            equipmentType: "VRV",
            netUnitPrice: "120.00",
            vendorDiscountBps: 6500,
            clientDiscountBps: 4200,
            effectiveFrom: "2026-01-01",
          },
        ],
      }),
      lines: [
        line({
          equipmentType: "VRV",
          brand: "Daikin",
          vendorId: "VENDOR-1",
          itemMasterId: "ITEM-1",
          internalMaterialUnitCost: "100.00",
        }),
      ],
    });

    expect(result.lines[0].internal.materialUnit).toBe("120.00");
    expect(result.lines[0].client.materialUnit).toBe("342.86");
    expect(result.lines[0].client.discount).toBe("144.00");
    expect(result.lines[0].appliedDiscount?.source).toBe("price-book");
    expect(result.lines[0].priceBookEntryId).toBe("pb-1");
  });

  it("sorts sections, categories and first-seen subcategories", () => {
    const result = priceQuote({
      profile: profile({
        sections: [
          { id: "s1", name: "First", order: 1 },
          { id: "s2", name: "Second", order: 2 },
        ],
        categories: [
          { category: "Z", order: 1, materialMarkupBps: 0, laborMarkupBps: 0, isEquipment: false },
          { category: "A", order: 2, materialMarkupBps: 0, laborMarkupBps: 0, isEquipment: false },
        ],
      }),
      lines: [
        line({ id: "1", section: "Second", category: "A", subcategory: "later" }),
        line({ id: "2", section: "First", category: "A", subcategory: "first" }),
        line({ id: "3", section: "First", category: "Z", subcategory: "z" }),
        line({ id: "4", section: "First", category: "A", subcategory: "first" }),
      ],
    });

    expect(result.lines.map((item) => item.lineId)).toEqual(["3", "2", "4", "1"]);
    expect(result.sections.map((section) => section.section)).toEqual(["First", "Second"]);
  });

  it("prices the synthetic 40-line fixture to the expected centavos", () => {
    const input = { profile: syntheticProfile, lines: syntheticLines };
    const result = priceQuote(input);
    const findings = validateQuote(input);

    expect(result.lines).toHaveLength(40);
    expect(result.sections).toHaveLength(4);
    expect(findings).toEqual([]);
    expect(result.totals).toMatchObject({
      internalMaterial: "1952941.80",
      internalLabor: "504899.41",
      internalTotal: "2457841.21",
      clientMaterialBeforeDiscount: "3660017.00",
      clientLabor: "807853.17",
      clientTotalBeforeDiscount: "4467870.17",
      equipmentDiscount: "866545.98",
      extraDiscount: "500.00",
      totalDiscount: "867045.98",
      netExclusive: "3600824.19",
      vat: "432098.90",
      grossInclusive: "4032923.09",
      margin: "1142982.98",
    });
  });

  it("keeps legacy-unrounded mode available for workbook parity", () => {
    const legacy = priceQuote({
      profile: { ...syntheticProfile, roundingMode: "legacy-unrounded" },
      lines: syntheticLines,
    });

    expect(legacy.totals.internalTotal).toBe("2457841.18");
    expect(legacy.totals.clientTotalBeforeDiscount).toBe("4467868.93");
    expect(legacy.totals.netExclusive).toBe("3600822.97");
    expect(legacy.totals.vat).toBe("432098.76");
    expect(legacy.totals.grossInclusive).toBe("4032921.73");
  });

  it("respects arithmetic invariants across the fixture", () => {
    const result = priceQuote({ profile: syntheticProfile, lines: syntheticLines });
    const money = /^-?\d+\.\d{2}$/;

    for (const line of result.lines) {
      for (const value of [
        line.internal.materialUnit,
        line.internal.laborUnit,
        line.internal.materialTotal,
        line.internal.laborTotal,
        line.internal.total,
        line.client.materialUnit,
        line.client.laborUnit,
        line.client.materialTotal,
        line.client.laborTotal,
        line.client.discount,
        line.client.totalBeforeDiscount,
        line.client.total,
        line.margin,
      ]) {
        expect(value).toMatch(money);
      }
      if (!line.isEquipment) expect(line.client.discount).toBe("0.00");
    }

    const lineTotal = result.lines.reduce(
      (total, line) => total + Number(line.client.totalBeforeDiscount),
      0
    );
    expect(lineTotal.toFixed(2)).toBe(result.totals.clientTotalBeforeDiscount);
    expect(
      (Number(result.totals.netExclusive) + Number(result.totals.vat)).toFixed(2)
    ).toBe(result.totals.grossInclusive);
    expect(
      (
        Number(result.totals.clientTotalBeforeDiscount) -
        Number(result.totals.totalDiscount)
      ).toFixed(2)
    ).toBe(result.totals.netExclusive);
  });

  it("hides cost fields from the client DTO and exposes them internally", () => {
    const result = priceQuote({ profile: profile(), lines: [line({ equipmentType: "VRV" })] });
    const client = projectClientQuote(result);
    const internal = projectInternalQuote(result);

    const clientJson = JSON.stringify(client);
    expect(clientJson).not.toContain("internalMaterial");
    expect(clientJson).not.toContain("vendorDiscount");
    expect(clientJson).not.toContain("margin");
    expect(internal.lines[0].internalTotal).toBe("110.00");
    expect(internal.lines[0].appliedDiscount?.vendorDiscountBps).toBe(6000);
  });
});
