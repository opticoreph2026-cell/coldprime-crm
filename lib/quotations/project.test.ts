import { describe, expect, it } from "vitest";
import { buildDefaultPricingProfile, runQuotationPricing } from "./defaults";
import { projectQuotationRevisionForViewer, type RawQuotationRevision } from "./project";
import { divide, formatDecimal, parseDecimal, parseQuantity } from "@/lib/pricing/decimal";

describe("Quotation projection & decimal unit-price invariants", () => {
  it("strips internalTotal inside totals.sections when cost.view is absent", () => {
    const profile = buildDefaultPricingProfile();
    const { pricing, lintWarnings, lintErrors } = runQuotationPricing({
      profile,
      lines: [
        {
          id: "line-1",
          section: "Ground Floor",
          category: "A. EQUIPMENT",
          description: "VRV Outdoor Unit",
          quantity: "2",
          unit: "unit",
          equipmentType: "VRV",
          internalMaterialUnitCost: "100000.00",
          internalLaborUnitCost: "5000.00",
          supplier: "Daikin PH",
          leadTimeDays: 14,
        },
      ],
    });

    const revision: RawQuotationRevision = {
      id: "rev-1",
      quotationId: "quote-1",
      revisionNumber: 1,
      label: "Initial Rev 1",
      isFrozen: false,
      pricingProfile: profile,
      totals: {
        ...pricing.totals,
        sections: pricing.sections,
      },
      netExclusive: pricing.totals.netExclusive,
      vatAmount: pricing.totals.vat,
      discountAmount: pricing.totals.totalDiscount,
      grossInclusive: pricing.totals.grossInclusive,
      internalCost: pricing.totals.internalTotal,
      marginAmount: pricing.totals.margin,
      engineVersion: pricing.engineVersion,
      profileHash: pricing.profileHash,
      lintWarnings,
      lintErrors,
      createdById: null,
      createdAt: "2026-12-21T00:00:00.000Z",
    };

    const masked = projectQuotationRevisionForViewer(revision, {
      canViewCost: false,
      canViewMargin: false,
    });
    const maskedTotals = masked.totals as {
      internalTotal?: string;
      margin?: string;
      sections?: Array<{ section: string; clientNet: string; internalTotal?: string }>;
    };
    expect(maskedTotals.internalTotal).toBeUndefined();
    expect(maskedTotals.margin).toBeUndefined();
    expect(maskedTotals.sections).toHaveLength(1);
    expect(maskedTotals.sections?.[0]?.clientNet).toBeDefined();
    expect(maskedTotals.sections?.[0]?.internalTotal).toBeUndefined();

    const full = projectQuotationRevisionForViewer(revision, {
      canViewCost: true,
      canViewMargin: true,
    });
    const fullTotals = full.totals as {
      internalTotal?: string;
      margin?: string;
      sections?: Array<{ internalTotal?: string }>;
    };
    expect(fullTotals.internalTotal).toBeDefined();
    expect(fullTotals.margin).toBeDefined();
    expect(fullTotals.sections?.[0]?.internalTotal).toBeDefined();
  });

  it("uses exact decimal division (half away from zero) for repeating unit prices", () => {
    const qty = parseQuantity("3");
    const total = parseDecimal("100.00");
    const unitPrice = formatDecimal(divide(total, qty), 2);
    expect(unitPrice).toBe("33.33");

    const halfUpQty = parseQuantity("2");
    const halfUpTotal = parseDecimal("0.05");
    expect(formatDecimal(divide(halfUpTotal, halfUpQty), 2)).toBe("0.03");
  });
});
