import { z } from "zod";
import { STATUS_SEMANTICS } from "@/lib/enums";

export const statusDefinitionCreateSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(100),
  type: z.string().trim().min(1, "Type is required").max(50),
  semantic: z.enum(STATUS_SEMANTICS).nullable().optional(),
  probability: z.number().int().min(0).max(100).nullable().optional(),
  sortOrder: z.number().int().min(0).optional(),
});

export const statusDefinitionUpdateSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(100).optional(),
  isActive: z.boolean().optional(),
  semantic: z.enum(STATUS_SEMANTICS).nullable().optional(),
  probability: z.number().int().min(0).max(100).nullable().optional(),
  sortOrder: z.number().int().min(0).optional(),
});

export const statusReorderSchema = z.object({
  type: z.string().trim().min(1).max(50),
  ids: z.array(z.string().min(1)).min(1).max(200),
});
