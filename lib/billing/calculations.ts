export interface InvoiceTaxSplit {
  subtotalNet: number;
  vatAmount: number;
  grossAmount: number;
}

function roundCentavos(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

/**
 * Splits a billing amount cleanly into Net Exclusive, VAT, and Gross Inclusive.
 */
export function computeInvoiceTaxSplit(input: {
  amount: number;
  vatRateBps?: number;
  vatInclusive?: boolean;
}): InvoiceTaxSplit {
  const amt = Math.max(0, roundCentavos(input.amount));
  const rate = Math.max(0, input.vatRateBps ?? 1200) / 10000;

  if (rate === 0) {
    return { subtotalNet: amt, vatAmount: 0, grossAmount: amt };
  }

  if (input.vatInclusive !== false) {
    const subtotalNet = roundCentavos(amt / (1 + rate));
    const vatAmount = roundCentavos(amt - subtotalNet);
    return { subtotalNet, vatAmount, grossAmount: amt };
  }

  const subtotalNet = amt;
  const vatAmount = roundCentavos(subtotalNet * rate);
  const grossAmount = roundCentavos(subtotalNet + vatAmount);
  return { subtotalNet, vatAmount, grossAmount };
}

export function deriveInvoiceCollectionStatus(input: {
  currentStatus: string;
  grossAmount: number;
  amountCollected: number;
  cwtCollected: number;
}): {
  balanceDue: number;
  nextStatus: "DRAFT" | "ISSUED" | "PARTIALLY_PAID" | "PAID" | "VOID";
} {
  if (input.currentStatus === "VOID") {
    return { balanceDue: 0, nextStatus: "VOID" };
  }
  const settled = roundCentavos(input.amountCollected + input.cwtCollected);
  const gross = roundCentavos(input.grossAmount);
  const balanceDue = Math.max(0, roundCentavos(gross - settled));

  if (settled <= 0) {
    return {
      balanceDue: gross,
      nextStatus: input.currentStatus === "DRAFT" ? "DRAFT" : "ISSUED",
    };
  }
  if (balanceDue <= 0.01) {
    return { balanceDue: 0, nextStatus: "PAID" };
  }
  return { balanceDue, nextStatus: "PARTIALLY_PAID" };
}
