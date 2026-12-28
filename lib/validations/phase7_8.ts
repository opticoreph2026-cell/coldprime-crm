import { z } from "zod";
import { optDate, optId, optNumber, optString } from "./index";

export const designScheduleItemSchema = z.object({
  id: z.string().optional(),
  tagCode: z.string().trim().min(1, "Tag code is required").max(40),
  equipmentType: optString(80),
  area: optString(120),
  description: z.string().trim().min(1, "Description is required").max(400),
  quantity: z.union([z.number().positive(), z.string().trim().min(1)]),
  unit: z.string().trim().min(1).max(30).default("unit"),
  coolingCapacityTr: optNumber(),
  airflowCfm: optNumber(),
  powerKw: optNumber(),
  itemMasterId: optId(),
  estimatedUnitCost: optNumber(),
});

export const designRequestCreateSchema = z.object({
  title: z.string().trim().min(1, "Design request title is required").max(200),
  opportunityId: optId(),
  companyId: optId(),
  assigneeId: optId(),
  status: z
    .enum(["REQUESTED", "IN_PROGRESS", "FOR_REVIEW", "APPROVED", "REVISED"])
    .optional()
    .default("REQUESTED"),
  priority: z.enum(["Low", "Normal", "High", "Urgent"]).optional().default("Normal"),
  systemType: optString(80),
  coolingCapacityTr: optNumber(),
  airflowCfm: optNumber(),
  areaSqm: optNumber(),
  drawingRef: optString(300),
  dueDate: optDate(),
  valueEngineeringNotes: optString(3000),
  notes: optString(3000),
  scheduleItems: z.array(designScheduleItemSchema).max(300).optional(),
});

export const designRequestUpdateSchema = designRequestCreateSchema.partial().extend({
  version: z.number().int().positive().optional(),
});

export const poLineInputSchema = z.object({
  itemMasterId: optId(),
  description: z.string().trim().min(1, "Item description is required").max(400),
  unit: z.string().trim().min(1).max(30).default("unit"),
  qtyOrdered: z.union([z.number().positive(), z.string().trim().min(1)]),
  qtyReceived: z.union([z.number().min(0), z.string().trim()]).optional(),
  unitCost: z.union([z.number().min(0), z.string().trim().min(1)]),
});

export const purchaseOrderCreateSchema = z.object({
  title: z.string().trim().min(1, "PO title is required").max(200),
  vendorId: z.string().min(1, "Vendor is required").max(50),
  projectId: optId(),
  quotationId: optId(),
  issueDate: optDate(),
  expectedDelivery: optDate(),
  paymentTerms: optString(120),
  vatInclusive: z.boolean().optional().default(true),
  notes: optString(2000),
  lines: z.array(poLineInputSchema).min(1, "At least one PO line is required").max(200),
});

export const purchaseOrderUpdateSchema = z.object({
  status: z
    .enum([
      "DRAFT",
      "PENDING_APPROVAL",
      "APPROVED",
      "ISSUED",
      "PARTIALLY_RECEIVED",
      "RECEIVED",
      "CANCELLED",
    ])
    .optional(),
  expectedDelivery: optDate(),
  paymentTerms: optString(120),
  notes: optString(2000),
  approveDecision: z.enum(["APPROVE"]).optional(),
  receiveLines: z
    .array(
      z.object({
        lineId: z.string().min(1),
        receiveQty: z.union([z.number().min(0), z.string().trim().min(1)]),
        warehouseId: optId(),
      })
    )
    .optional(),
  version: z.number().int().positive().optional(),
});
