import { describe, expect, it } from "vitest";
import { projectClientQuote } from "@/lib/pricing/dto";
import { buildDefaultPricingProfile, runQuotationPricing } from "./defaults";
import { buildQuotationPdfBuffer } from "./pdf";

describe("Client Quotation PDF generator (Phase 5)", () => {
  it("builds a valid PDF buffer using ClientQuoteDTO without internal cost leakage", () => {
    const profile = buildDefaultPricingProfile({
      applyClientDiscount: true,
      extraDiscount: "0.00",
    });
    const { pricing } = runQuotationPricing({
      lines: [
        {
          id: "l1",
          sourceRow: 0,
          section: "Ground Floor",
          category: "A. EQUIPMENT",
          description: "Daikin VRV Outdoor Unit 10HP",
          quantity: "2",
          unit: "set",
          equipmentType: "VRV",
          internalMaterialUnitCost: "100000.00",
          internalLaborUnitCost: "9375.00",
        },
      ],
      profile,
    });
    const clientDto = projectClientQuote(pricing);

    const buf = buildQuotationPdfBuffer({
      quoteNumber: "CEC0758",
      revisionNumber: 1,
      title: "Cebu Office HVAC Retrofit",
      status: "ISSUED",
      customerPoNumber: "PO-2026-001",
      company: { name: "ACME Corp", city: "Cebu City" },
      clientDto,
      branchIdentity: {
        letterheadName: "Coldprime HVAC & IAQ Solutions (Cebu)",
        vatTin: null,
        pcabLicense: null,
        termsItems: [],
      },
    });

    expect(buf.subarray(0, 4).toString("ascii")).toBe("%PDF");
    const text = buf.toString("latin1");
    expect(text).toContain("CEC0758");
    expect(text).toContain("Cebu Office HVAC Retrofit");
    expect(text).not.toContain(pricing.totals.internalTotal);
    expect(text).not.toContain(pricing.totals.margin);
  });
});
