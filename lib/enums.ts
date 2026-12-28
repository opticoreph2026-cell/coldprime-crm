// Plain enum option lists shared by API validation and client UI.
// Keep in sync with prisma/schema.prisma enums.

export const COMPANY_TYPES = [
  "GENERAL_CONTRACTOR",
  "MEPF_CONSULTANT",
  "PROPERTY_DEVELOPER",
  "FACILITY_MANAGER",
  "BUILDING_OWNER",
  "HEALTHCARE",
  "HOSPITALITY",
  "EDUCATION",
  "RETAIL_MALL",
  "INDUSTRIAL",
  "FOOD_BEVERAGE",
  "GOVERNMENT",
  "DATA_CENTER",
  "OTHER",
] as const;

export const COMPANY_TYPE_LABELS: Record<string, string> = {
  GENERAL_CONTRACTOR: "General Contractor",
  MEPF_CONSULTANT: "MEPF Consultant",
  PROPERTY_DEVELOPER: "Property Developer",
  FACILITY_MANAGER: "Facility Manager",
  BUILDING_OWNER: "Building Owner",
  HEALTHCARE: "Healthcare",
  HOSPITALITY: "Hospitality",
  EDUCATION: "Education",
  RETAIL_MALL: "Retail / Mall",
  INDUSTRIAL: "Industrial",
  FOOD_BEVERAGE: "Food & Beverage",
  GOVERNMENT: "Government",
  DATA_CENTER: "Data Center",
  OTHER: "Other",
};

export const ACCREDITATION_STATUSES = [
  "NOT_STARTED",
  "DOCUMENTS_SUBMITTED",
  "UNDER_REVIEW",
  "ACCREDITED",
  "REJECTED",
] as const;

export const ACCREDITATION_STATUS_LABELS: Record<string, string> = {
  NOT_STARTED: "Not Started",
  DOCUMENTS_SUBMITTED: "Documents Submitted",
  UNDER_REVIEW: "Under Review",
  ACCREDITED: "Accredited",
  REJECTED: "Rejected",
};

export const LEAD_TYPES = [
  "PROJECT_BID",
  "DESIGN_PARTNERSHIP",
] as const;

export const LEAD_TYPE_LABELS: Record<string, string> = {
  PROJECT_BID: "Project Bid",
  DESIGN_PARTNERSHIP: "Design Partnership",
};

export const DOCUMENT_CATEGORIES = [
  "Company Profile",
  "Accreditation Form",
  "Permit",
  "Quotation",
  "Contract",
  "Product Data Sheet",
  "Other",
] as const;

/**
 * Status semantics stored on StatusDefinition.semantic. Application logic
 * reads these values instead of matching status names.
 */
export const STATUS_SEMANTICS = [
  "open",
  "won",
  "lost",
  "disqualified",
  "nurture",
  "on_hold",
  "converted",
] as const;

export type StatusSemantic = (typeof STATUS_SEMANTICS)[number];

export const STATUS_SEMANTIC_LABELS: Record<string, string> = {
  open: "Open / in progress",
  won: "Won",
  lost: "Lost",
  disqualified: "Disqualified",
  nurture: "Nurture",
  on_hold: "On hold",
  converted: "Converted",
};

/** Semantic values that close an opportunity from the active pipeline. */
export const TERMINAL_SEMANTICS = [
  "won",
  "lost",
  "disqualified",
  "converted",
] as const;

/** Closing outcome semantics that require capturing reason/notes via Outcome flow. */
export const CLOSING_SEMANTICS = ["won", "lost", "disqualified"] as const;

export function isClosingSemantic(semantic?: string | null): boolean {
  return typeof semantic === "string" && (CLOSING_SEMANTICS as readonly string[]).includes(semantic);
}

export const QUOTATION_PRIORITIES = ["Urgent", "High", "Normal", "Low"] as const;
export type QuotationPriority = (typeof QUOTATION_PRIORITIES)[number];

export const ACTIVITY_CATEGORIES = [
  "call",
  "email",
  "meeting",
  "task",
  "note",
  "event",
] as const;

export const ACTIVITY_STATUSES = [
  "Open",
  "In Progress",
  "Completed",
  "Cancelled",
] as const;

/** Activity workflow states that close a task/event. */
export const ACTIVITY_CLOSED_STATUSES = ["Completed", "Cancelled"] as const;

export const PROJECT_SUB_STATUSES = [
  "Not Started",
  "In Progress",
  "Completed",
  "Passed",
  "Failed",
  "Deficiencies",
] as const;

export const CONTACT_ROLES = [
  "Decision Maker",
  "Influencer",
  "Technical Evaluator",
  "Procurement",
  "Accounting",
] as const;

export const CONTACT_STATUSES = ["Active", "Inactive"] as const;

export const ACCOUNT_RELATIONSHIP_ROLES = [
  "Owner/End-client",
  "Developer",
  "General Contractor",
  "MEP Consultant",
  "Mechanical Subcontractor",
] as const;

export const LEAD_SOURCES = [
  "Referral",
  "Invitation to Bid (ITB)",
  "Walk-in",
  "Website Form",
  "Repeat Client",
  "Consultant Recommendation",
  "Other",
] as const;

export const LOSS_REASONS = [
  "Price",
  "Specification",
  "Relationship",
  "Timeline",
  "Competitor",
  "No budget",
  "Other",
] as const;

export const DISQUALIFICATION_REASONS = [
  "No budget",
  "Out of scope",
  "Outside service area",
  "Duplicate",
  "Unresponsive",
  "Other",
] as const;

export const WIN_REASONS = [
  "Price",
  "Technical fit",
  "Relationship",
  "Delivery timeline",
  "After-sales support",
  "Other",
] as const;

export function isCompanyType(v: unknown): v is string {
  return typeof v === "string" && (COMPANY_TYPES as readonly string[]).includes(v);
}

export function isAccreditationStatus(v: unknown): v is string {
  return typeof v === "string" && (ACCREDITATION_STATUSES as readonly string[]).includes(v);
}

export function isLeadType(v: unknown): v is string {
  return typeof v === "string" && (LEAD_TYPES as readonly string[]).includes(v);
}
