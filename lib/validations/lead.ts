import { z } from "zod";
import { LEAD_TYPES, LEAD_SOURCES } from "@/lib/enums";
import { optDate, optEmail, optId, optNumber, optString } from "./index";

export const leadCreateSchema = z.object({
  companyId: optId(),
  contactId: optId(),
  title: optString(200),
  companyName: optString(200),
  contactName: optString(200),
  email: optEmail(),
  phone: optString(40),
  source: z.enum(LEAD_SOURCES).or(z.string().max(200)).optional(),
  type: z.enum(LEAD_TYPES).optional(),
  status: z.string().max(80).optional(),
  priority: z.enum(["Low", "Medium", "High"]).optional(),
  disqualificationReason: optString(200),
  disqualificationNotes: optString(2000),
  notes: optString(5000),
  assignedTo: optString(120),
});

export const leadUpdateSchema = leadCreateSchema.partial().extend({
  version: z.number().int().positive().optional(),
});

export const leadConvertSchema = z.object({
  companyId: optId(),
  contactId: optId(),
  companyName: optString(200),
  contactName: optString(200),
  email: optEmail(),
  phone: optString(40),
  title: optString(200),
  // When true, create a new account even if duplicate matches were found.
  confirmDuplicate: z.boolean().optional(),
  opportunity: z
    .object({
      type: z.enum(LEAD_TYPES).optional(),
      status: z.string().max(80).optional(),
      priority: z.enum(["Low", "Medium", "High"]).optional(),
      source: optString(200),
      estimatedValue: optNumber(),
      legacyAmount: optNumber(),
      ownerId: optId(),
      assignedTo: optString(120),
      nextStep: optString(500),
      closeDate: optDate(),
      nextFollowUp: optDate(),
      notes: optString(5000),
    })
    .optional(),
});

export type LeadCreateInput = z.infer<typeof leadCreateSchema>;
export type LeadConvertInput = z.infer<typeof leadConvertSchema>;
