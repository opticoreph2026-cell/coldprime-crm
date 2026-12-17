// Seed data for branch status definitions. Logic never matches these names;
// it reads StatusDefinition.semantic and StatusDefinition.probability instead.

export interface StatusSeed {
  name: string;
  semantic: "open" | "won" | "lost" | "disqualified" | "nurture" | "on_hold" | "converted";
  probability: number;
  sortOrder: number;
}

/** Opportunity pipeline stages (union of Accreditation, Project Bid, Design Partnership). */
export const OPPORTUNITY_STATUS_SEED: StatusSeed[] = [
  { name: "New", semantic: "open", probability: 10, sortOrder: 10 },
  { name: "Contacted", semantic: "open", probability: 20, sortOrder: 20 },
  { name: "Documents Submitted", semantic: "open", probability: 40, sortOrder: 30 },
  { name: "Under Review", semantic: "open", probability: 60, sortOrder: 40 },
  { name: "Accredited", semantic: "won", probability: 100, sortOrder: 50 },
  { name: "Rejected", semantic: "lost", probability: 0, sortOrder: 60 },
  { name: "Quotation Sent", semantic: "open", probability: 40, sortOrder: 70 },
  { name: "Negotiation", semantic: "open", probability: 70, sortOrder: 80 },
  { name: "Won", semantic: "won", probability: 100, sortOrder: 90 },
  { name: "Lost", semantic: "lost", probability: 0, sortOrder: 100 },
  { name: "Technical Discussion", semantic: "open", probability: 40, sortOrder: 110 },
  { name: "Proposal Sent", semantic: "open", probability: 60, sortOrder: 120 },
  { name: "Confirmed", semantic: "won", probability: 100, sortOrder: 130 },
  { name: "Inactive", semantic: "lost", probability: 0, sortOrder: 140 },
  { name: "On Hold", semantic: "on_hold", probability: 25, sortOrder: 150 },
  { name: "Nurture", semantic: "nurture", probability: 15, sortOrder: 160 },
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
