import { z } from "zod";
import { optDate, optId, optNumber, optString } from "./index";

export const termClauseSchema = z.object({
  clauseNumber: z.number().int().min(1).max(100),
  title: z.string().trim().min(1, "Clause title is required").max(120),
  body: z.string().trim().min(1, "Clause text is required").max(4000),
});

export const branchProfileUpdateSchema = z.object({
  letterheadName: optString(200),
  address: optString(500),
  city: optString(120),
  phone: optString(80),
  email: optString(160),
  website: optString(200),
  vatTin: optString(80),
  pcabLicense: optString(80),
  secReg: optString(80),
  bankName: optString(160),
  bankAccountName: optString(160),
  bankAccountNumber: optString(120),
  signatoryName: optString(160),
  signatoryTitle: optString(160),
  termsTitle: optString(160),
  termsItems: z.array(termClauseSchema).max(30).optional(),
  discountApprovalEnabled: z.boolean().optional(),
  maxAutoDiscountBps: z.number().int().min(0).max(10000).optional(),
  minAutoMarginBps: z.number().int().min(-5000).max(10000).optional(),
  poApprovalThreshold: optNumber().refine(
    (v) => v === undefined || v === null || Number(v) >= 0,
    "PO approval threshold must be non-negative"
  ),
  approverRole: z.enum(["HEAD_ADMIN", "BRANCH_ADMIN"]).optional(),
  eInvoicingEnabled: z.boolean().optional(),
  withholdingAgentEnabled: z.boolean().optional(),
});

export const approvalCreateSchema = z.object({
  quotationId: z.string().min(1, "Quotation is required").max(50),
  type: z
    .enum(["QUOTATION_DISCOUNT", "QUOTATION_MARGIN", "PURCHASE_ORDER"])
    .default("QUOTATION_DISCOUNT"),
  reason: z.string().trim().min(3, "Please provide a reason for approval").max(2000),
  approverId: optId(),
});

export const approvalDecisionSchema = z.object({
  decision: z.enum(["APPROVED", "REJECTED", "CANCELLED"]),
  decisionNotes: optString(2000),
});

export const quotationCustomerPoPatchSchema = z.object({
  customerPoNumber: optString(120),
  customerPoDate: optDate(),
  customerPoNotes: optString(2000),
});
