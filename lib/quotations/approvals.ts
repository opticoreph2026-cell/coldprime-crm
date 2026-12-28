export interface ApprovalPolicyConfig {
  discountApprovalEnabled: boolean;
  maxAutoDiscountBps: number;
  minAutoMarginBps: number;
  poApprovalThreshold: number;
  approverRole: string;
}

export interface RevisionApprovalMetrics {
  discountBps: number;
  marginBps: number;
  netExclusive: number;
  totalDiscount: number;
  requiresApproval: boolean;
  reasons: string[];
}

/**
 * Computes discount % and margin % (in basis points) for a revision and checks
 * whether manager approval is required under the branch's Setup policy.
 */
export function evaluateQuotationApprovalPolicy(
  totals: {
    clientTotalBeforeDiscount?: string | number | null;
    totalDiscount?: string | number | null;
    netExclusive?: string | number | null;
    margin?: string | number | null;
  },
  policy: ApprovalPolicyConfig
): RevisionApprovalMetrics {
  const beforeDisc = Number(totals.clientTotalBeforeDiscount ?? 0) || 0;
  const totalDisc = Number(totals.totalDiscount ?? 0) || 0;
  const netExcl = Number(totals.netExclusive ?? 0) || 0;
  const margin = Number(totals.margin ?? 0) || 0;

  const discountBps = beforeDisc > 0 ? Math.round((totalDisc / beforeDisc) * 10000) : 0;
  const marginBps = netExcl > 0 ? Math.round((margin / netExcl) * 10000) : 0;

  if (!policy.discountApprovalEnabled) {
    return {
      discountBps,
      marginBps,
      netExclusive: netExcl,
      totalDiscount: totalDisc,
      requiresApproval: false,
      reasons: [],
    };
  }

  const reasons: string[] = [];
  if (discountBps > policy.maxAutoDiscountBps) {
    reasons.push(
      `Client discount (${(discountBps / 100).toFixed(2)}%) exceeds auto-approval limit (${(policy.maxAutoDiscountBps / 100).toFixed(2)}%).`
    );
  }
  if (netExcl > 0 && marginBps < policy.minAutoMarginBps) {
    reasons.push(
      `Net margin (${(marginBps / 100).toFixed(2)}%) is below minimum threshold (${(policy.minAutoMarginBps / 100).toFixed(2)}%).`
    );
  }

  return {
    discountBps,
    marginBps,
    netExclusive: netExcl,
    totalDiscount: totalDisc,
    requiresApproval: reasons.length > 0,
    reasons,
  };
}
