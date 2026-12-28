import { z } from "zod";
import { optDate, optId, optNumber, optString } from "./index";

export const milestoneCreateSchema = z.object({
  projectId: z.string().min(1, "Project is required").max(50),
  quotationId: optId(),
  name: z.string().trim().min(1, "Milestone name is required").max(160),
  percentage: optNumber(),
  amount: z.union([z.number().positive("Amount must be greater than zero"), z.string().trim().min(1)]),
  dueDate: optDate(),
  sortOrder: z.number().int().min(0).optional(),
  notes: optString(1000),
});

export const milestoneUpdateSchema = milestoneCreateSchema.partial().extend({
  status: z.enum(["PLANNED", "INVOICED", "PAID", "CANCELLED"]).optional(),
});

export const invoiceCreateSchema = z.object({
  projectId: z.string().min(1, "Project is required").max(50),
  milestoneId: optId(),
  invoiceNumber: optString(60),
  invoiceType: z.enum(["SALES_INVOICE", "BILLING_STATEMENT"]).default("SALES_INVOICE"),
  issueDate: optDate(),
  dueDate: optDate(),
  grossAmount: z.union([z.number().positive("Amount must be positive"), z.string().trim().min(1)]),
  vatRateBps: z.number().int().min(0).max(5000).optional().default(1200),
  vatInclusive: z.boolean().optional().default(true),
  cwtExpected: optNumber(),
  notes: optString(2000),
});

export const invoiceUpdateSchema = z.object({
  status: z.enum(["DRAFT", "ISSUED", "PARTIALLY_PAID", "PAID", "VOID"]).optional(),
  dueDate: optDate(),
  cwtExpected: optNumber(),
  eInvoiceStatus: z
    .enum(["NOT_APPLICABLE", "PENDING_SUBMISSION", "SUBMITTED", "ACCEPTED"])
    .optional(),
  eInvoiceRef: optString(120),
  notes: optString(2000),
  version: z.number().int().positive().optional(),
});

export const collectionCreateSchema = z.object({
  invoiceId: z.string().min(1, "Invoice is required").max(50),
  receiptNumber: z.string().trim().min(1, "Receipt / OR number is required").max(80),
  paymentMethod: z.enum(["CASH", "CHECK", "BANK_TRANSFER", "ONLINE"]).default("BANK_TRANSFER"),
  referenceNo: optString(120),
  amountPaid: z.union([z.number().positive("Amount must be greater than zero"), z.string().trim().min(1)]),
  collectedDate: optDate(),
  notes: optString(1000),
});

export const withholdingCreateSchema = z.object({
  invoiceId: z.string().min(1, "Invoice is required").max(50),
  certificateNumber: optString(80),
  atcCode: z.string().trim().min(2).max(20).optional().default("WC120"),
  rateBps: z.number().int().min(0).max(3000).optional().default(200),
  taxBase: optNumber(),
  taxWithheld: z.union([z.number().positive("Tax withheld must be greater than zero"), z.string().trim().min(1)]),
  periodFrom: optDate(),
  periodTo: optDate(),
  receivedDate: optDate(),
  status: z.enum(["PENDING", "RECEIVED", "FILED"]).optional().default("RECEIVED"),
  notes: optString(1000),
});

export const withholdingUpdateSchema = z.object({
  certificateNumber: optString(80),
  status: z.enum(["PENDING", "RECEIVED", "FILED"]).optional(),
  receivedDate: optDate(),
  notes: optString(1000),
});
