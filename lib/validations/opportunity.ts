import { z } from "zod";
import { LEAD_TYPES } from "@/lib/enums";
import { optDate, optId, optNumber, optString } from "./index";

const stringArray = () =>
  z.array(z.string().trim().min(1).max(120)).max(50).optional();

const baseOpportunityFields = {
  companyId: optId(),
  contactId: optId(),
  type: z.enum(LEAD_TYPES).optional(),
  status: z.string().max(80).optional(),
  source: optString(200),
  industry: optString(100),
  priority: z.enum(["Low", "Medium", "High"]).optional(),
  estimatedValue: optNumber(),
  manualCogs: optNumber(),
  manualTax: optNumber(),
  manualDiscount: optNumber(),
  legacyAmount: optNumber(),
  assignedTo: optString(120),
  ownerId: optId(),
  nextStep: optString(500),
  closeDate: optDate(),
  productsOfInterest: stringArray(),
  teamMembers: stringArray(),
  notes: optString(5000),
  lastContactDate: optDate(),
  nextFollowUp: optDate(),
  competitorId: optId(),
  bidInvitationDate: optDate(),
  bidDeadline: optDate(),
  preBidConferenceAt: optDate(),
  siteVisitDate: optDate(),
  bidBondRequired: z.boolean().optional(),
  bidBondAmount: optNumber(),
  bidSubmissionStatus: optString(100),
};

export const opportunityCreateSchema = z.object(baseOpportunityFields);

export const opportunityUpdateSchema = z.object(baseOpportunityFields).partial().extend({
  version: z.number().int().positive().optional(),
});

export const opportunityOutcomeSchema = z.object({
  status: z.string().max(80).optional(),
  outcomeReason: optString(200),
  outcomeNotes: optString(5000),
  competitorId: optId(),
  outcomePriceGap: optNumber(),
  createProject: z.boolean().optional(),
  projectName: optString(200),
  version: z.number().int().positive().optional(),
});

export const opportunityContactRoleSchema = z.object({
  contactId: z.string().min(1, "Contact is required").max(50),
  role: z.string().trim().min(1, "Role is required").max(80),
  isPrimary: z.boolean().optional(),
});

export const opportunityMergeSchema = z.object({
  primaryId: z.string().min(1, "Primary opportunity is required").max(50),
  duplicateId: z.string().min(1, "Duplicate opportunity is required").max(50),
});

export type OpportunityCreateInput = z.infer<typeof opportunityCreateSchema>;
