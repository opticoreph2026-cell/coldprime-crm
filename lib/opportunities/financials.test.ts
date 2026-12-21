import { describe, expect, it } from "vitest";
import {
  buildOpportunityFinancialSummary,
  projectOpportunityWithFinancials,
} from "./financials";

describe("Opportunity financial summary & FLS projection", () => {
  it("computes VAT-inclusive manual gross profit and margin % with exact centavos", () => {
    const summary = buildOpportunityFinancialSummary(
      {
        estimatedValue: "1120000.00",
        manualDiscount: "50000.00",
        manualTax: "120000.00",
        manualCogs: "700000.00",
        probability: 40,
      },
      { canViewCost: true, canViewMargin: true }
    );

    expect(summary).toEqual({
      sourceType: "manual",
      sourceLabel: "Manual estimate",
      isQuoteLinked: false,
      amount: "1120000.00",
      expectedRevenue: "448000.00",
      discount: "50000.00",
      tax: "120000.00",
      cogs: "700000.00",
      grossProfit: "300000.00",
      marginPct: "30.00",
    });
  });

  it("derives summary from linked quotation revision and locks manual override", () => {
    const summary = buildOpportunityFinancialSummary(
      {
        estimatedValue: "999999.00",
        manualTax: "100.00",
        manualCogs: "100.00",
        probability: 70,
        quoteSource: {
          quotationId: "q_1",
          quoteNumber: "CEC0758",
          revisionId: "rev_2",
          revisionNumber: 2,
          grossInclusive: "2240000.00",
          discountAmount: "15000.00",
          vatAmount: "240000.00",
          internalCost: "1400000.00",
        },
      },
      { canViewCost: true, canViewMargin: true }
    );

    expect(summary.sourceType).toBe("quotation");
    expect(summary.sourceLabel).toBe("Quotation CEC0758 rev 2");
    expect(summary.isQuoteLinked).toBe(true);
    expect(summary.amount).toBe("2240000.00");
    expect(summary.expectedRevenue).toBe("1568000.00");
    expect(summary.grossProfit).toBe("600000.00");
    expect(summary.marginPct).toBe("30.00");
  });

  it("strips COGS, grossProfit, marginPct, and manualCogs when user lacks cost/margin capability", () => {
    const projectedNoCost = projectOpportunityWithFinancials(
      {
        id: "opp_1",
        estimatedValue: "112000.00",
        manualTax: "12000.00",
        manualDiscount: "5000.00",
        manualCogs: "65000.00",
        probability: 50,
      },
      { canViewCost: false, canViewMargin: false }
    );

    expect("manualCogs" in projectedNoCost).toBe(false);
    expect("cogs" in projectedNoCost.financialSummary).toBe(false);
    expect("grossProfit" in projectedNoCost.financialSummary).toBe(false);
    expect("marginPct" in projectedNoCost.financialSummary).toBe(false);
    expect(projectedNoCost.financialSummary.expectedRevenue).toBe("56000.00");
    expect(projectedNoCost.financialSummary.discount).toBe("5000.00");
    expect(projectedNoCost.financialSummary.tax).toBe("12000.00");

    const projectedCostOnly = projectOpportunityWithFinancials(
      {
        id: "opp_1",
        estimatedValue: "112000.00",
        manualTax: "12000.00",
        manualDiscount: "5000.00",
        manualCogs: "65000.00",
        probability: 50,
      },
      { canViewCost: true, canViewMargin: false }
    );

    expect(projectedCostOnly.manualCogs).toBe("65000.00");
    expect(projectedCostOnly.financialSummary.cogs).toBe("65000.00");
    expect("grossProfit" in projectedCostOnly.financialSummary).toBe(false);
    expect("marginPct" in projectedCostOnly.financialSummary).toBe(false);
  });
});
