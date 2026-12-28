import { z } from "zod";
import { VAT_DISPLAY_MODES, ROUNDING_MODES } from "@/lib/pricing/types";
import { QUOTATION_PRIORITIES } from "@/lib/enums";
import { optDate, optId, optNumber, optString } from "./index";

export const itemMasterCreateSchema = z.object({
  sku: optString(80),
  name: z.string().trim().min(1, "Item name is required").max(240),
  category: optString(120),
  subcategory: optString(120),
  brand: optString(120),
  model: optString(120),
  unit: optString(40),
  equipmentType: optString(80),
  defaultMaterialCost: optNumber(),
  defaultLaborCost: optNumber(),
  defaultLeadTimeDays: z.union([z.number().int().min(0).max(3650), z.null()]).optional(),
  isActive: z.boolean().optional(),
  notes: optString(2000),
});

export const itemMasterUpdateSchema = itemMasterCreateSchema.partial().extend({
  version: z.number().int().positive().optional(),
});

export const priceBookCreateSchema = z.object({
  itemMasterId: z.string().min(1, "Item is required").max(50),
  vendorId: optId(),
  brand: optString(120),
  equipmentType: optString(80),
  netUnitPrice: z.union([z.number().min(0), z.string().trim().min(1)]),
  currency: z.enum(["PHP", "USD"]).optional().default("PHP"),
  vendorDiscountBps: z.union([z.number().int().min(0).max(9999), z.null()]).optional(),
  clientDiscountBps: z.union([z.number().int().min(0).max(9999), z.null()]).optional(),
  effectiveFrom: optDate(),
  effectiveTo: optDate(),
  isActive: z.boolean().optional().default(true),
  notes: optString(1000),
});

export const priceBookUpdateSchema = priceBookCreateSchema.partial().omit({ itemMasterId: true });

export const quotationLineInputSchema = z.object({
  id: z.string().optional(),
  optionGroupId: z.string().nullable().optional(),
  optionGroupName: z.string().trim().max(120).optional(),
  section: z.string().trim().min(1).max(160),
  category: z.string().trim().min(1).max(160),
  subcategory: z.string().trim().max(160).nullable().optional(),
  area: z.string().trim().max(160).nullable().optional(),
  description: z.string().trim().min(1).max(600),
  quantity: z.union([z.string().trim().min(1), z.number().nonnegative()]),
  unit: z.string().trim().min(1).max(40),
  equipmentType: z.string().trim().max(80).nullable().optional(),
  internalMaterialUnitCost: z.union([z.string().trim().min(1), z.number().nonnegative()]),
  internalLaborUnitCost: z.union([z.string().trim().min(1), z.number().nonnegative()]),
  supplier: z.string().trim().max(160).nullable().optional(),
  leadTimeDays: z.number().int().min(0).max(3650).nullable().optional(),
  itemMasterId: optId(),
  vendorId: optId(),
  brand: z.string().trim().max(120).nullable().optional(),
  priceBookEntryId: optId(),
  materialMarkupBpsOverride: z.number().int().min(0).max(100000).nullable().optional(),
  laborMarkupBpsOverride: z.number().int().min(0).max(100000).nullable().optional(),
});

export const quotationCreateSchema = z.object({
  title: z.string().trim().min(1, "Quotation title is required").max(240),
  opportunityId: optId(),
  companyId: optId(),
  assigneeId: optId(),
  dueDate: optDate(),
  priority: z.enum(QUOTATION_PRIORITIES).optional().default("Normal"),
  vatDisplayMode: z.enum(VAT_DISPLAY_MODES).optional().default("exclusive"),
  validUntil: optDate(),
  notes: optString(5000),
  templateQuotationId: optId(),
});

export const quotationUpdateSchema = z.object({
  title: z.string().trim().min(1).max(240).optional(),
  opportunityId: optId(),
  companyId: optId(),
  assigneeId: optId(),
  dueDate: optDate(),
  priority: z.enum(QUOTATION_PRIORITIES).optional(),
  status: z.enum(["DRAFT", "IN_REVIEW", "ISSUED", "ACCEPTED", "SUPERSEDED", "CANCELLED"]).optional(),
  vatDisplayMode: z.enum(VAT_DISPLAY_MODES).optional(),
  validUntil: optDate(),
  notes: optString(5000),
  customerPoNumber: optString(120),
  customerPoDate: optDate(),
  customerPoNotes: optString(2000),
  currentRevisionNumber: z.number().int().positive().optional(),
  version: z.number().int().positive().optional(),
});

export const quotationRevisionActionSchema = z.object({
  action: z.enum(["save", "new_revision", "freeze"]).default("save"),
  revisionNumber: z.number().int().positive().optional(),
  label: optString(120),
  applyClientDiscount: z.boolean().optional(),
  extraDiscount: z.union([z.string().trim(), z.number().min(0)]).optional(),
  vatRateBps: z.number().int().min(0).max(5000).optional(),
  vatDisplayMode: z.enum(VAT_DISPLAY_MODES).optional(),
  roundingMode: z.enum(ROUNDING_MODES).optional(),
  sections: z
    .array(
      z.object({
        id: z.string().min(1),
        name: z.string().min(1),
        order: z.number().int().min(0),
      })
    )
    .optional(),
  optionGroups: z
    .array(
      z.object({
        id: z.string().optional(),
        name: z.string().trim().min(1).max(120),
        sortOrder: z.number().int().min(0).optional(),
        isSelected: z.boolean().default(true),
      })
    )
    .optional(),
  lines: z.array(quotationLineInputSchema).optional(),
});
