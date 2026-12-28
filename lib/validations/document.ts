import { z } from "zod";
import { DOCUMENT_CATEGORIES } from "@/lib/enums";
import { optId } from "./index";

export function isSafeHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export const documentCreateSchema = z.object({
  category: z.enum(DOCUMENT_CATEGORIES, { message: "Invalid category" }),
  fileName: z.string().trim().min(1, "File name is required").max(300),
  fileUrl: z
    .string()
    .trim()
    .min(1, "File URL is required")
    .max(2000)
    .refine(isSafeHttpUrl, "File URL must be a valid http:// or https:// URL"),
  companyId: optId(),
  opportunityId: optId(),
  projectId: optId(),
  accreditationId: optId(),
  vendorId: optId(),
  quotationId: optId(),
  designRequestId: optId(),
  invoiceId: optId(),
  serviceTicketId: optId(),
});
