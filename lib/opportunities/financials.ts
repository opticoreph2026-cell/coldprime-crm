import {
  ZERO,
  add,
  divide,
  formatDecimal,
  fromInt,
  multiply,
  parseDecimal,
  subtract,
  type DecimalValue,
} from "@/lib/pricing/decimal";

export interface QuoteFinancialSource {
  quotationId: string;
  quoteNumber: string;
  revisionId: string;
  revisionNumber: number;
  grossInclusive: number | string;
  discountAmount: number | string;
  vatAmount: number | string;
  internalCost?: number | string | null;
}

export interface OpportunityFinancialInput {
  estimatedValue?: number | string | null;
  manualDiscount?: number | string | null;
  manualTax?: number | string | null;
  manualCogs?: number | string | null;
  probability?: number | null;
  quoteSource?: QuoteFinancialSource | null;
}

export interface OpportunityFinancialSummary {
  sourceType: "quotation" | "manual";
  sourceLabel: string;
  isQuoteLinked: boolean;
  quotationId?: string;
  quoteNumber?: string;
  revisionNumber?: number;
  amount: string | null;
  expectedRevenue: string | null;
  discount: string | null;
  tax: string | null;
  cogs?: string | null;
  grossProfit?: string | null;
  marginPct?: string | null;
}

function toDecOrNull(value?: number | string | null): DecimalValue | null {
  if (value === null || value === undefined || value === "") return null;
  const str = typeof value === "number" ? String(value) : String(value).trim();
  if (!str) return null;
  return parseDecimal(str);
}

/**
 * Compute decimal-safe Opportunity financial summary.
 * Server-side FLS guards strip `cogs`, `grossProfit`, and `marginPct` unless
 * the caller holds the required cost/margin capabilities.
 */
export function buildOpportunityFinancialSummary(
  input: OpportunityFinancialInput,
  access: { canViewCost: boolean; canViewMargin: boolean }
): OpportunityFinancialSummary {
  const quote = input.quoteSource ?? null;
  const isQuoteLinked = Boolean(quote);
  const prob = typeof input.probability === "number" && Number.isFinite(input.probability)
    ? Math.max(0, Math.min(100, input.probability))
    : 0;

  const amountDec = quote ? toDecOrNull(quote.grossInclusive) : toDecOrNull(input.estimatedValue);
  const discountDec = quote ? toDecOrNull(quote.discountAmount) : toDecOrNull(input.manualDiscount);
  const taxDec = quote ? toDecOrNull(quote.vatAmount) : toDecOrNull(input.manualTax);
  const cogsDec = quote ? toDecOrNull(quote.internalCost) : toDecOrNull(input.manualCogs);

  const expectedRevenue = amountDec
    ? formatDecimal(
        divide(multiply(amountDec, fromInt(prob)), fromInt(100), 18),
        2
      )
    : null;

  const summary: OpportunityFinancialSummary = {
    sourceType: isQuoteLinked ? "quotation" : "manual",
    sourceLabel: quote
      ? `Quotation ${quote.quoteNumber} rev ${quote.revisionNumber}`
      : "Manual estimate",
    isQuoteLinked,
    ...(quote
      ? {
          quotationId: quote.quotationId,
          quoteNumber: quote.quoteNumber,
          revisionNumber: quote.revisionNumber,
        }
      : {}),
    amount: amountDec ? formatDecimal(amountDec, 2) : null,
    expectedRevenue,
    discount: discountDec ? formatDecimal(discountDec, 2) : null,
    tax: taxDec ? formatDecimal(taxDec, 2) : null,
  };

  if (!access.canViewCost) {
    return summary;
  }

  summary.cogs = cogsDec ? formatDecimal(cogsDec, 2) : null;

  if (!access.canViewMargin) {
    return summary;
  }

  // Gross Profit = Amount - Tax - COGS; Margin % = Gross Profit / (Amount - Tax)
  if (amountDec && cogsDec) {
    const netExTax = subtract(amountDec, taxDec ?? fromInt(ZERO));
    const grossProfit = subtract(netExTax, cogsDec);
    summary.grossProfit = formatDecimal(grossProfit, 2);

    if (netExTax.coefficient > ZERO) {
      const pct = divide(multiply(grossProfit, fromInt(100)), netExTax, 18);
      summary.marginPct = formatDecimal(pct, 2);
    } else {
      summary.marginPct = null;
    }
  } else {
    summary.grossProfit = null;
    summary.marginPct = null;
  }

  // Unused helper reference silence check
  void add;

  return summary;
}

/**
 * Strip server-side restricted financial fields from an Opportunity payload
 * based on the viewer's capabilities and attach computed `financialSummary`.
 */
export function projectOpportunityWithFinancials<
  T extends {
    estimatedValue?: unknown;
    manualCogs?: unknown;
    manualTax?: unknown;
    manualDiscount?: unknown;
    probability?: number | null;
  }
>(
  opportunity: T,
  access: { canViewCost: boolean; canViewMargin: boolean },
  quoteSource?: QuoteFinancialSource | null
): Omit<T, "manualCogs"> & {
  manualCogs?: number | string | null;
  financialSummary: OpportunityFinancialSummary;
} {
  const numOrNull = (val: unknown): number | string | null => {
    if (val === null || val === undefined || val === "") return null;
    if (typeof val === "number") return val;
    return String(val);
  };

  const financialSummary = buildOpportunityFinancialSummary(
    {
      estimatedValue: numOrNull(opportunity.estimatedValue),
      manualDiscount: numOrNull(opportunity.manualDiscount),
      manualTax: numOrNull(opportunity.manualTax),
      manualCogs: numOrNull(opportunity.manualCogs),
      probability: opportunity.probability,
      quoteSource,
    },
    access
  );

  const rest = { ...opportunity } as Record<string, unknown>;
  if (!access.canViewCost) {
    delete rest.manualCogs;
  } else {
    rest.manualCogs = numOrNull(opportunity.manualCogs);
  }
  rest.manualTax = numOrNull(opportunity.manualTax);
  rest.manualDiscount = numOrNull(opportunity.manualDiscount);
  rest.financialSummary = financialSummary;

  return rest as Omit<T, "manualCogs"> & {
    manualCogs?: number | string | null;
    financialSummary: OpportunityFinancialSummary;
  };
}
