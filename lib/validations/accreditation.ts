import { z } from "zod";
import { ACCREDITATION_STATUSES } from "@/lib/enums";
import { optDate, optString } from "./index";

export const accreditationCreateSchema = z.object({
  companyId: z.string().trim().min(1, "Company is required").max(50),
  status: z.enum(ACCREDITATION_STATUSES).optional(),
  submittedAt: optDate(),
  decisionAt: optDate(),
  notes: optString(5000),
});

export const accreditationUpdateSchema = accreditationCreateSchema
  .partial()
  .omit({ companyId: true })
  .extend({
    version: z.number().int().positive().optional(),
  });

export type AccreditationCreateInput = z.infer<typeof accreditationCreateSchema>;
