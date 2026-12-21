// Seed data for branch status definitions. Logic never matches these names;
// it reads StatusDefinition.semantic, sortOrder, and probability instead.

export interface StatusSeed {
  name: string;
  semantic: "open" | "won" | "lost" | "disqualified" | "nurture" | "on_hold" | "converted";
  probability: number;
  sortOrder: number;
}

/**
 * Canonical ordered Opportunity pipeline stages shared across Project Bids
 * and Design Partnerships. Accreditation lives on its own model.
 */
export const OPPORTUNITY_STATUS_SEED: StatusSeed[] = [
  { name: "New", semantic: "open", probability: 10, sortOrder: 10 },
  { name: "Contacted", semantic: "open", probability: 20, sortOrder: 20 },
  { name: "Technical Review", semantic: "open", probability: 35, sortOrder: 30 },
  { name: "Quotation Sent", semantic: "open", probability: 55, sortOrder: 40 },
  { name: "Negotiation", semantic: "open", probability: 75, sortOrder: 50 },
  { name: "Won", semantic: "won", probability: 100, sortOrder: 60 },
  { name: "Lost", semantic: "lost", probability: 0, sortOrder: 70 },
  { name: "On Hold", semantic: "on_hold", probability: 25, sortOrder: 80 },
  { name: "Nurture", semantic: "nurture", probability: 15, sortOrder: 90 },
];

/** True Lead (Inquiry) intake statuses: New -> Contacted -> Qualified / Disqualified / Converted. */
export const LEAD_STATUS_SEED: StatusSeed[] = [
  { name: "New", semantic: "open", probability: 10, sortOrder: 10 },
  { name: "Contacted", semantic: "open", probability: 30, sortOrder: 20 },
  { name: "Qualified", semantic: "open", probability: 60, sortOrder: 30 },
  { name: "Disqualified", semantic: "disqualified", probability: 0, sortOrder: 40 },
  { name: "Converted", semantic: "converted", probability: 100, sortOrder: 50 },
];

/** Legacy export kept for older scripts; names only. */
export const APPROVED_STATUS_LEAD: string[] = OPPORTUNITY_STATUS_SEED.map((row) => row.name);
