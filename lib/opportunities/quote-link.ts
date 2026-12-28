import { prisma } from "@/lib/prisma";
import type { QuoteFinancialSource } from "@/lib/opportunities/financials";

export const QUOTATION_SOURCE_RANK: Record<string, number> = {
  ACCEPTED: 1,
  ISSUED: 2,
  IN_REVIEW: 3,
  DRAFT: 4,
};

export interface CandidateQuoteRecord {
  id: string;
  opportunityId: string | null;
  quoteNumber: string;
  status: string;
  currentRevisionNumber: number;
  updatedAt: Date | string;
  revisions: Array<{
    id: string;
    revisionNumber: number;
    grossInclusive: unknown;
    discountAmount: unknown;
    vatAmount: unknown;
    internalCost: unknown;
  }>;
}

/**
 * Deterministically select the primary quotation source for an Opportunity from
 * a list of non-deleted candidates, prioritizing ACCEPTED -> ISSUED -> IN_REVIEW -> DRAFT
 * (excluding CANCELLED and SUPERSEDED) and breaking ties by most recently updated.
 */
export function selectPrimaryQuoteCandidate<T extends CandidateQuoteRecord>(
  candidates: readonly T[]
): T | null {
  const eligible = candidates.filter(
    (q) => q.status !== "CANCELLED" && q.status !== "SUPERSEDED"
  );
  if (eligible.length === 0) return null;

  const sorted = [...eligible].sort((a, b) => {
    const rankA = QUOTATION_SOURCE_RANK[a.status] ?? 99;
    const rankB = QUOTATION_SOURCE_RANK[b.status] ?? 99;
    if (rankA !== rankB) return rankA - rankB;
    return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
  });

  return sorted[0] ?? null;
}

/**
 * Fetch the linked quotation summary for each Opportunity id (using each
 * quotation's currentRevisionNumber). Prioritizes ACCEPTED -> ISSUED -> IN_REVIEW -> DRAFT
 * and excludes CANCELLED / SUPERSEDED quotations.
 */
export async function getQuoteSourcesByOpportunityIds(
  opportunityIds: readonly string[]
): Promise<Map<string, QuoteFinancialSource>> {
  const result = new Map<string, QuoteFinancialSource>();
  if (opportunityIds.length === 0) return result;

  const quotations = await prisma.quotation.findMany({
    where: {
      opportunityId: { in: [...opportunityIds] },
      deletedAt: null,
      status: { notIn: ["CANCELLED", "SUPERSEDED"] },
    },
    orderBy: [{ updatedAt: "desc" }],
    select: {
      id: true,
      opportunityId: true,
      quoteNumber: true,
      status: true,
      currentRevisionNumber: true,
      updatedAt: true,
      revisions: {
        select: {
          id: true,
          revisionNumber: true,
          grossInclusive: true,
          discountAmount: true,
          vatAmount: true,
          internalCost: true,
        },
      },
    },
  });

  const grouped = new Map<string, typeof quotations>();
  for (const quote of quotations) {
    if (!quote.opportunityId) continue;
    const list = grouped.get(quote.opportunityId) ?? [];
    list.push(quote);
    grouped.set(quote.opportunityId, list);
  }

  for (const [oppId, group] of grouped) {
    const chosen = selectPrimaryQuoteCandidate(group);
    if (!chosen) continue;
    const rev =
      chosen.revisions.find((r) => r.revisionNumber === chosen.currentRevisionNumber) ??
      chosen.revisions[0];
    if (!rev) continue;

    result.set(oppId, {
      quotationId: chosen.id,
      quoteNumber: chosen.quoteNumber,
      revisionId: rev.id,
      revisionNumber: rev.revisionNumber,
      grossInclusive: String(rev.grossInclusive),
      discountAmount: String(rev.discountAmount),
      vatAmount: String(rev.vatAmount),
      internalCost: String(rev.internalCost),
    });
  }

  return result;
}

export async function getCurrentOpportunityQuoteSource(
  opportunityId: string
): Promise<QuoteFinancialSource | null> {
  const map = await getQuoteSourcesByOpportunityIds([opportunityId]);
  return map.get(opportunityId) ?? null;
}
