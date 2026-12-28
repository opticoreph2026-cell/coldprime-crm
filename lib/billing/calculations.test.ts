import { describe, expect, it } from "vitest";
import { computeInvoiceTaxSplit, deriveInvoiceCollectionStatus } from "./calculations";

describe("Phase 6 billing, tax split, and collection balance calculations", () => {
  it("splits a 12% VAT-inclusive gross amount into net + VAT accurately", () => {
    const split = computeInvoiceTaxSplit({ amount: 112000, vatRateBps: 1200, vatInclusive: true });
    expect(split.subtotalNet).toBe(100000);
    expect(split.vatAmount).toBe(12000);
    expect(split.grossAmount).toBe(112000);
  });

  it("adds 12% VAT cleanly for VAT-exclusive input amounts", () => {
    const split = computeInvoiceTaxSplit({ amount: 100000, vatRateBps: 1200, vatInclusive: false });
    expect(split.subtotalNet).toBe(100000);
    expect(split.vatAmount).toBe(12000);
    expect(split.grossAmount).toBe(112000);
  });

  it("combines cash collected and BIR 2307 CWT to mark invoices PARTIALLY_PAID or PAID", () => {
    const partial = deriveInvoiceCollectionStatus({
      currentStatus: "ISSUED",
      grossAmount: 112000,
      amountCollected: 50000,
      cwtCollected: 0,
    });
    expect(partial.nextStatus).toBe("PARTIALLY_PAID");
    expect(partial.balanceDue).toBe(62000);

    // Cash 110,000 + 2% CWT on 100k net = 2,000 -> 112,000 PAID
    const full = deriveInvoiceCollectionStatus({
      currentStatus: "PARTIALLY_PAID",
      grossAmount: 112000,
      amountCollected: 110000,
      cwtCollected: 2000,
    });
    expect(full.nextStatus).toBe("PAID");
    expect(full.balanceDue).toBe(0);
  });
});
