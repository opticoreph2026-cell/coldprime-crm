import { z } from "zod";
import { optString } from "./index";

export const competitorCreateSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(200),
  brandsCarried: optString(2000),
  typicalPricing: optString(500),
  website: optString(300),
  notes: optString(5000),
  isActive: z.boolean().optional(),
});

export const competitorUpdateSchema = competitorCreateSchema.partial().extend({
  version: z.number().int().positive().optional(),
});
