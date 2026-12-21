import { prisma } from "@/lib/prisma";
import type { QuoteFinancialSource } from "@/lib/opportunities/financials";

/**
 * Fetch the linked quotation summary for each Opportunity id (using each
 * quotation's currentRevisionNumber). When multiple quotations target one
 * opportunity, the most recently updated non-deleted quotation wins.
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
      status: { not: "CANCELLED" },
    },
    orderBy: [{ updatedAt: "desc" }],
    select: {
      id: true,
      opportunityId: true,
      quoteNumber: true,
      currentRevisionNumber: true,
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

  for (const quote of quotations) {
    if (!quote.opportunityId || result.has(quote.opportunityId)) continue;
    const rev =
      quote.revisions.find((r) => r.revisionNumber === quote.currentRevisionNumber) ??
      quote.revisions[0];
    if (!rev) continue;

    result.set(quote.opportunityId, {
      quotationId: quote.id,
      quoteNumber: quote.quoteNumber,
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
