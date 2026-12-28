export const QUOTATION_STATUSES = [
  "DRAFT",
  "IN_REVIEW",
  "ISSUED",
  "ACCEPTED",
  "SUPERSEDED",
  "CANCELLED",
] as const;

export type QuotationStatusValue = (typeof QUOTATION_STATUSES)[number];

const ALLOWED_QUOTATION_TRANSITIONS: Record<QuotationStatusValue, readonly QuotationStatusValue[]> = {
  DRAFT: ["DRAFT", "IN_REVIEW", "ISSUED", "CANCELLED"],
  IN_REVIEW: ["IN_REVIEW", "DRAFT", "ISSUED", "CANCELLED"],
  ISSUED: ["ISSUED", "ACCEPTED", "IN_REVIEW", "SUPERSEDED", "CANCELLED"],
  ACCEPTED: ["ACCEPTED", "ISSUED", "SUPERSEDED", "CANCELLED"],
  SUPERSEDED: ["SUPERSEDED", "DRAFT"],
  CANCELLED: ["CANCELLED", "DRAFT"],
};

/** Valid next Quotation lifecycle statuses (always includes current status). */
export function getAllowedQuotationTransitions(current: string): QuotationStatusValue[] {
  const key = current as QuotationStatusValue;
  const list = ALLOWED_QUOTATION_TRANSITIONS[key];
  return list ? [...list] : [...QUOTATION_STATUSES];
}

export function canTransitionQuotationStatus(from: string, to: string): boolean {
  if (from === to) return true;
  return getAllowedQuotationTransitions(from).includes(to as QuotationStatusValue);
}

export function describeQuotationTransitionRule(from: string, to: string): string {
  if (from === "DRAFT" && to === "ACCEPTED") {
    return "A quotation must be Issued before it can be marked Accepted.";
  }
  return `Cannot change quotation status directly from ${from} to ${to}. Allowed next statuses: ${getAllowedQuotationTransitions(from).join(", ")}.`;
}
