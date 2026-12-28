import { describe, expect, it } from "vitest";
import { evaluateQuotationApprovalPolicy } from "./approvals";

describe("Quotation discount & margin approval policy evaluation", () => {
  const basePolicy = {
    discountApprovalEnabled: true,
    maxAutoDiscountBps: 2500, // 25%
    minAutoMarginBps: 1500,   // 15%
    poApprovalThreshold: 500000,
    approverRole: "HEAD_ADMIN",
  };

  it("requires no approval when policy enforcement is disabled", () => {
    const res = evaluateQuotationApprovalPolicy(
      {
        clientTotalBeforeDiscount: "100000",
        totalDiscount: "45000",
        netExclusive: "55000",
        margin: "2000",
      },
      { ...basePolicy, discountApprovalEnabled: false }
    );
    expect(res.requiresApproval).toBe(false);
    expect(res.reasons).toEqual([]);
  });

  it("flags quotes exceeding max auto discount or falling below min margin", () => {
    const res = evaluateQuotationApprovalPolicy(
      {
        clientTotalBeforeDiscount: "100000",
        totalDiscount: "30000", // 30% > 25%
        netExclusive: "70000",
        margin: "7000",         // 10% < 15%
      },
      basePolicy
    );
    expect(res.requiresApproval).toBe(true);
    expect(res.discountBps).toBe(3000);
    expect(res.marginBps).toBe(1000);
    expect(res.reasons).toHaveLength(2);
  });

  it("passes cleanly when within thresholds", () => {
    const res = evaluateQuotationApprovalPolicy(
      {
        clientTotalBeforeDiscount: "100000",
        totalDiscount: "20000", // 20% <= 25%
        netExclusive: "80000",
        margin: "20000",        // 25% >= 15%
      },
      basePolicy
    );
    expect(res.requiresApproval).toBe(false);
    expect(res.reasons).toEqual([]);
  });
});
