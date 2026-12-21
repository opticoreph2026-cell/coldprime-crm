import { describe, expect, it } from "vitest";
import {
  projectQuotationLineForViewer,
  projectQuotationRevisionForViewer,
  type RawQuotationLine,
  type RawQuotationRevision,
} from "./project";
import { buildDefaultPricingProfile } from "./defaults";

const sampleLine: RawQuotationLine = {
  id: "line-1",
  revisionId: "rev-1",
  optionGroupId: null,
  sortOrder: 0,
  section: "Ground Floor",
  category: "A. EQUIPMENT",
  subcategory: null,
  area: null,
  description: "10HP VRV Outdoor Unit",
  quantity: "2",
  unit: "unit",
  equipmentType: "VRV",
  internalMaterialUnitCost: "120000.00",
  internalLaborUnitCost: "5000.00",
  supplier: "Daikin Philippines",
  leadTimeDays: 14,
  itemMasterId: "item-1",
  vendorId: "vendor-1",
  brand: "Daikin",
  priceBookEntryId: "pb-1",
  materialMarkupBpsOverride: 1000,
  laborMarkupBpsOverride: 6000,
  clientUnitPrice: "185000.00",
  clientLineTotal: "370000.00",
  internalLineTotal: "250000.00",
};

const sampleRevision: RawQuotationRevision = {
  id: "rev-1",
  quotationId: "quote-1",
  revisionNumber: 1,
  label: "Initial Rev 1",
  isFrozen: false,
  pricingProfile: buildDefaultPricingProfile(),
  totals: {
    clientTotalBeforeDiscount: "370000.00",
    totalDiscount: "0.00",
    netExclusive: "370000.00",
    vat: "44400.00",
    grossInclusive: "414400.00",
    internalMaterial: "240000.00",
    internalLabor: "10000.00",
    internalTotal: "250000.00",
    margin: "120000.00",
  },
  netExclusive: "370000.00",
  vatAmount: "44400.00",
  discountAmount: "0.00",
  grossInclusive: "414400.00",
  internalCost: "250000.00",
  marginAmount: "120000.00",
  engineVersion: "3a.1.0",
  profileHash: "abc123",
  lintWarnings: 0,
  lintErrors: 0,
  createdById: "user-1",
  createdAt: "2026-12-21T00:00:00.000Z",
  optionGroups: [],
  lines: [sampleLine],
};

describe("Quotation FLS projection", () => {
  it("strips internal costs, vendor discount bps, supplier, and margin for sales viewers without cost.view or margin.view", () => {
    const projected = projectQuotationRevisionForViewer(sampleRevision, {
      canViewCost: false,
      canViewMargin: false,
    });

    expect(projected.grossInclusive).toBe("414400.00");
    expect(projected.netExclusive).toBe("370000.00");
    expect(projected).not.toHaveProperty("internalCost");
    expect(projected).not.toHaveProperty("marginAmount");
    expect(projected).not.toHaveProperty("marginPct");

    const totals = projected.totals as Record<string, unknown>;
    expect(totals).not.toHaveProperty("internalMaterial");
    expect(totals).not.toHaveProperty("internalLabor");
    expect(totals).not.toHaveProperty("internalTotal");
    expect(totals).not.toHaveProperty("margin");

    const profile = projected.pricingProfile as {
      equipmentDiscounts: Array<Record<string, unknown>>;
    };
    expect(profile.equipmentDiscounts[0]).not.toHaveProperty("vendorDiscountBps");
    expect(profile.equipmentDiscounts[0]).toHaveProperty("clientDiscountBps");

    const lines = projected.lines as Array<Record<string, unknown>>;
    expect(lines[0].clientLineTotal).toBe("370000.00");
    expect(lines[0]).not.toHaveProperty("internalMaterialUnitCost");
    expect(lines[0]).not.toHaveProperty("internalLaborUnitCost");
    expect(lines[0]).not.toHaveProperty("internalLineTotal");
    expect(lines[0]).not.toHaveProperty("supplier");
    expect(lines[0]).not.toHaveProperty("vendorId");
    expect(lines[0]).not.toHaveProperty("priceBookEntryId");
  });

  it("includes internal costs and margin for viewers with cost.view and margin.view", () => {
    const line = projectQuotationLineForViewer(sampleLine, {
      canViewCost: true,
      canViewMargin: true,
    });
    expect(line.internalMaterialUnitCost).toBe("120000.00");
    expect(line.supplier).toBe("Daikin Philippines");

    const projected = projectQuotationRevisionForViewer(sampleRevision, {
      canViewCost: true,
      canViewMargin: true,
    });
    expect(projected.internalCost).toBe("250000.00");
    expect(projected.marginAmount).toBe("120000.00");
    expect(projected.marginPct).toBe("32.43");
  });
});
