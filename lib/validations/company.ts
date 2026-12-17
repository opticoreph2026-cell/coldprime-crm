import { z } from "zod";
import { COMPANY_TYPES, ACCREDITATION_STATUSES } from "@/lib/enums";
import { optEmail, optId, optString } from "./index";

export const companyCreateSchema = z.object({
  name: z.string().trim().min(1, "Company name is required").max(200),
  registeredName: optString(300),
  tin: optString(40),
  parentCompanyId: optId(),
  type: z.enum(COMPANY_TYPES).optional(),
  accreditationStatus: z.enum(ACCREDITATION_STATUSES).optional(),
  industry: z.string().max(100).optional(),
  barangay: optString(120),
  city: optString(120),
  province: optString(120),
  address: optString(500),
  website: optString(300),
  email: optEmail(),
  mobile1: optString(30),
  mobile2: optString(30),
  mobile3: optString(30),
  landline1: optString(30),
  landline2: optString(30),
  landline3: optString(30),
  status: z.string().max(50).optional(),
  notes: optString(5000),
  source: optString(200),
});

export const companyCreateRequestSchema = companyCreateSchema.extend({
  confirmDuplicate: z.boolean().optional(),
});

export const companyUpdateSchema = companyCreateSchema.partial().extend({
  accreditationSubmittedAt: z.union([z.string().max(40), z.null()]).optional(),
  accreditationDecisionAt: z.union([z.string().max(40), z.null()]).optional(),
  version: z.number().int().positive().optional(),
});

export const accountRelationshipCreateSchema = z.object({
  toCompanyId: z.string().min(1, "Related account is required").max(50),
  role: z.string().trim().min(1, "Relationship role is required").max(80),
  notes: optString(1000),
});

export const companyMergeSchema = z.object({
  primaryId: z.string().min(1, "Primary account is required").max(50),
  duplicateId: z.string().min(1, "Duplicate account is required").max(50),
});

export type CompanyCreateInput = z.infer<typeof companyCreateSchema>;
