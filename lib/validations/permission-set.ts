import { z } from "zod";
import { CAPABILITIES } from "@/lib/access";

const capabilitySchema = z.enum(CAPABILITIES);

export const permissionSetCreateSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(80),
  description: z.union([z.string().trim().max(300), z.null()]).optional(),
  isActive: z.boolean().optional(),
  capabilities: z.array(capabilitySchema).max(CAPABILITIES.length).default([]),
});

export const permissionSetUpdateSchema = permissionSetCreateSchema.partial();

export const userPermissionSetsSchema = z.object({
  permissionSetIds: z.array(z.string().trim().min(1).max(50)).max(30),
});
